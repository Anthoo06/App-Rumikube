import { describe, expect, test } from 'vitest';
import { clamp, fit, reveal, toScreen, toWorld, viewOf, zoomAt, type Camera } from './camera';

const camera: Camera = { x: 10, y: 5, size: 40 };
const board = { width: 400, height: 200 };

test('aller vers l’écran et revenir', () => {
  expect(toScreen(camera, { x: 11, y: 6 })).toEqual({ x: 40, y: 40 });
  expect(toWorld(camera, { x: 40, y: 40 })).toEqual({ x: 11, y: 6 });
  expect(viewOf(camera, board)).toEqual({ left: 10, top: 5, right: 20, bottom: 10 });
});

describe('zoom', () => {
  test('le point visé ne bouge pas', () => {
    const point = { x: 120, y: 60 };
    const closer = zoomAt(camera, point, 1.5);
    expect(closer.size).toBe(60);
    expect(toWorld(closer, point)).toEqual(toWorld(camera, point));
  });

  test('il a des limites', () => {
    expect(zoomAt(camera, { x: 0, y: 0 }, 1000).size).toBeLessThan(120);
    expect(zoomAt(camera, { x: 0, y: 0 }, 0.0001).size).toBeGreaterThan(8);
  });
});

describe('tout voir', () => {
  test('centre le contenu sans l’agrandir plus que voulu', () => {
    const seen = fit({ left: 0, top: 0, right: 4, bottom: 2 }, board, 50);
    expect(seen.size).toBe(50);
    expect(viewOf(seen, board)).toEqual({ left: -2, top: -1, right: 6, bottom: 3 });
  });

  test('rétrécit jusqu’à ce que tout tienne', () => {
    const content = { left: -3, top: 0, right: 27, bottom: 5 };
    const view = viewOf(fit(content, board, 50), board);
    expect(view.left).toBeLessThanOrEqual(-3);
    expect(view.right).toBeGreaterThanOrEqual(27);
    expect(view.bottom).toBeGreaterThanOrEqual(5);
  });
});

describe('montrer une combinaison', () => {
  test('déjà visible : rien ne bouge', () => {
    expect(reveal(camera, board, { left: 12, top: 6, right: 16, bottom: 8 })).toBe(camera);
  });

  test('un peu dehors : on dézoome juste assez, sans perdre ce que l’on voyait', () => {
    const next = reveal(camera, board, { left: 18, top: 6, right: 22, bottom: 8 });
    const view = viewOf(next, board);
    expect(next.size).toBeLessThan(40);
    expect(view.left).toBeLessThanOrEqual(10);
    expect(view.right).toBeGreaterThanOrEqual(22);
  });

  test('trop loin pour rester lisible : on s’y déplace sans dézoomer', () => {
    const next = reveal(camera, board, { left: 60, top: 6, right: 64, bottom: 8 });
    expect(next.size).toBe(40);
    const view = viewOf(next, board);
    expect(view.left).toBeLessThanOrEqual(60);
    expect(view.right).toBeGreaterThanOrEqual(64);
    expect(next.y).toBe(5);
  });
});

test('suivre une tuile que l’on vient de lâcher ne change jamais le zoom', () => {
  const next = reveal(camera, board, { left: 18, top: 6, right: 22, bottom: 8 }, false);
  expect(next.size).toBe(40);
  expect(next.y).toBe(5);
  expect(viewOf(next, board).right).toBeGreaterThanOrEqual(22);
});

test('on ne peut pas se perdre loin des tuiles', () => {
  const content = { left: 0, top: 0, right: 10, bottom: 10 };
  const lost = clamp({ x: 500, y: -500, size: 40 }, board, content);
  const view = viewOf(lost, board);
  expect(view.left).toBeLessThan(10);
  expect(view.bottom).toBeGreaterThan(0);
  expect(clamp({ x: 2, y: 2, size: 40 }, board, content)).toEqual({ x: 2, y: 2, size: 40 });
});
