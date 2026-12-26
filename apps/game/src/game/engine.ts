import { createEngine, type EngineApi } from '@rumikube/bridge';

let shared: Promise<EngineApi> | undefined;

/** Le moteur, le même pour toute l'application, créé à la première demande. */
export const getEngine = (): Promise<EngineApi> => (shared ??= createEngine());
