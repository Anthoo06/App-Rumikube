// Des relais publics gratuits (MQTT 3.1.1 sur WebSocket) font passer les messages d'un appareil à l'autre.
// Tout part par chacun d'eux : un seul suffit. Rien n'est garanti, room.ts répare donc les messages perdus.

/** À garder en accord avec `connect-src` dans src-tauri/tauri.conf.json. */
export const RELAYS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
  'wss://mqtt.eclipseprojects.io:443/mqtt',
];

export interface Relay {
  /** `to` : une autre adresse que celle que l'on écoute. */
  send: (payload: Uint8Array<ArrayBuffer>, to?: string) => void;
  /** L'application revient à l'écran : le téléphone a pu couper les connexions. */
  wake: () => void;
  close: () => void;
}

const KEEP_ALIVE = 30;
const MAX_PACKET = 512 * 1024;
const encoder = new TextEncoder();

/** Un texte MQTT : sa longueur sur deux octets, puis ses octets. */
const field = (value: string): number[] => {
  const bytes = encoder.encode(value);
  return [bytes.length >> 8, bytes.length & 255, ...bytes];
};

export function packet(head: number, body: readonly number[], payload: Uint8Array = new Uint8Array()): Uint8Array<ArrayBuffer> {
  const size: number[] = [];
  let rest = body.length + payload.length;
  do {
    size.push((rest & 127) | (rest > 127 ? 128 : 0));
    rest >>= 7;
  } while (rest > 0);
  const bytes = new Uint8Array(1 + size.length + body.length + payload.length);
  bytes.set([head, ...size, ...body]);
  bytes.set(payload, 1 + size.length + body.length);
  return bytes;
}

/** Découpe ce qui arrive : un paquet peut être en plusieurs morceaux, ou plusieurs dans un seul. */
export function packetReader(onPacket: (head: number, body: Uint8Array<ArrayBuffer>) => void): (bytes: Uint8Array) => void {
  let kept = new Uint8Array();
  return (bytes) => {
    const all = new Uint8Array(kept.length + bytes.length);
    all.set(kept);
    all.set(bytes, kept.length);
    let at = 0;
    while (at < all.length) {
      let size = 0;
      let start = at + 1;
      for (let shift = 0; ; shift += 7) {
        const byte = all[start++];
        if (byte === undefined) { kept = all.slice(at); return; }
        size |= (byte & 127) << shift;
        if (byte < 128) break;
        if (shift > 21) throw new Error('paquet illisible');
      }
      if (size > MAX_PACKET) throw new Error('paquet trop grand');
      if (start + size > all.length) break;
      onPacket(all[at]!, all.slice(start, start + size));
      at = start + size;
    }
    kept = all.slice(at);
  };
}

/** Un relais, reconnecté sans fin. `onReady` : abonné, puis coupé. */
function connect(url: string, topic: string, onMessage: (payload: Uint8Array<ArrayBuffer>) => void, onReady: (isReady: boolean) => void): Relay {
  let socket: WebSocket | null = null;
  let isReady = false;
  let isClosed = false;
  let failures = 0;
  let lastHeard = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const setReady = (value: boolean) => {
    if (isReady === value) return;
    isReady = value;
    onReady(value);
  };

  function open() {
    clearTimeout(retry);
    const mine = new WebSocket(url, 'mqtt');
    socket = mine;
    lastHeard = Date.now();
    mine.binaryType = 'arraybuffer';
    const read = packetReader((head, body) => {
      const kind = head >> 4;
      if (kind === 2) {
        if (body[1] !== 0) mine.close();
        else mine.send(packet(0x82, [0, 1, ...field(topic), 0]));
      } else if (kind === 9) {
        if (body[2] === 128) return mine.close();
        failures = 0;
        setReady(true);
      } else if (kind === 3) onMessage(body.slice(2 + ((body[0]! << 8) | body[1]!)));
    });
    mine.onopen = () => mine.send(packet(0x10, [...field('MQTT'), 4, 2, 0, KEEP_ALIVE, ...field(`rk${crypto.randomUUID().replaceAll('-', '').slice(0, 18)}`)]));
    mine.onmessage = ({ data }) => {
      if (socket !== mine) return;
      lastHeard = Date.now();
      try {
        read(new Uint8Array(data as ArrayBuffer));
      } catch {
        mine.close();
      }
    };
    mine.onclose = () => { if (socket === mine) lost(); };
  }

  function lost() {
    socket = null;
    setReady(false);
    if (!isClosed) retry = setTimeout(open, Math.min(30_000, 1000 * 2 ** failures++));
  }

  /** Sans attendre que le système remarque la coupure. */
  function drop() {
    const old = socket;
    lost();
    old?.close();
  }

  const ping = setInterval(() => {
    if (Date.now() - lastHeard > KEEP_ALIVE * 1500 && socket) drop();
    else if (isReady && socket?.readyState === WebSocket.OPEN) socket.send(packet(0xc0, []));
  }, KEEP_ALIVE * 500);

  open();
  return {
    send: (payload, to = topic) => { if (isReady && socket?.readyState === WebSocket.OPEN) socket.send(packet(0x30, field(to), payload)); },
    wake() {
      if (isClosed || (isReady && Date.now() - lastHeard < KEEP_ALIVE * 700)) return;
      failures = 0;
      if (socket) drop();
      open();
    },
    close() {
      isClosed = true;
      clearInterval(ping);
      clearTimeout(retry);
      const old = socket;
      socket = null;
      old?.close();
    },
  };
}

/** Tous les relais à la fois. `onOnline` : au moins un marche, ou plus aucun. */
export function connectRelays(topic: string, onMessage: (payload: Uint8Array<ArrayBuffer>) => void, onOnline: (isOnline: boolean) => void, urls: readonly string[] = RELAYS): Relay {
  let ready = 0;
  const relays = urls.map((url) => connect(url, topic, onMessage, (isReady) => {
    ready += isReady ? 1 : -1;
    // Chaque relais qui arrive compte : le premier n'est peut-être pas celui de l'ami.
    if (isReady || ready === 0) onOnline(ready > 0);
  }));
  return {
    send: (payload, to) => { for (const relay of relays) relay.send(payload, to); },
    wake: () => { for (const relay of relays) relay.wake(); },
    close: () => { for (const relay of relays) relay.close(); },
  };
}
