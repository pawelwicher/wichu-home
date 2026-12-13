import { signal } from '@angular/core';

/**
 * Minimalny opis narzedzia WebMCP - odpowiednik `WebMcpToolDescriptor` z @angular/core,
 * powtorzony lokalnie, bo typ generyczny schematu nie jest publicznie eksportowany.
 */
export interface RegisteredTool {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  execute: (args: never, client: { signal: AbortSignal }) => unknown;
}

export interface JsonSchema {
  type?: string;
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
}

interface RegisterOptions {
  signal?: AbortSignal;
}

interface ModelContext {
  registerTool(tool: RegisteredTool, options?: RegisterOptions): unknown;
}

/**
 * Skad pochodzi `modelContext`:
 * - `browser` - prawdziwe WebMCP przegladarki (np. Chrome z flaga), narzedzia widzi agent AI,
 * - `mock` - lokalna atrapa, narzedzia sa dostepne tylko z panelu /webmcp,
 * - `none` - nic nie zainstalowano (SSR albo przed wywolaniem `installModelContext`).
 */
export type ModelContextMode = 'browser' | 'mock' | 'none';

interface ModelContextHost {
  modelContext?: ModelContext;
}

const tools = signal<RegisteredTool[]>([]);
const mode = signal<ModelContextMode>('none');

/** Lista narzedzi zarejestrowanych przez aplikacje - zrodlo danych dla panelu /webmcp. */
export const registeredTools = tools.asReadonly();

/** Tryb dzialania WebMCP, pokazywany w panelu /webmcp. */
export const modelContextMode = mode.asReadonly();

/**
 * Przygotowuje `modelContext`, zanim Angular zarejestruje w nim narzedzia.
 *
 * Gdy przegladarka dostarcza prawdziwe WebMCP, zostaje ono w uzyciu, a jedynie `registerTool`
 * jest opakowane, zeby panel /webmcp znal liste narzedzi. W przeciwnym razie instalowana jest
 * atrapa `document.modelContext` / `navigator.modelContext` - bez niej Angular po cichu nic
 * by nie zarejestrowal.
 */
export function installModelContext(): void {
  if (typeof document === 'undefined') {
    return; // SSR / prerender - Angular i tak pomija rejestracje na serwerze
  }
  const doc = document as Document & ModelContextHost;
  const nav = navigator as Navigator & ModelContextHost;

  // Ta sama kolejnosc, w jakiej szuka Angular.
  const native = doc.modelContext ?? nav.modelContext;
  if (native) {
    mode.set(wrapNativeRegisterTool(native) ? 'browser' : 'none');
    return;
  }

  const mock: ModelContext = {
    registerTool: (tool, options) => {
      if (tools().some((registered) => registered.name === tool.name)) {
        throw new Error(`WebMCP: narzedzie o nazwie "${tool.name}" jest juz zarejestrowane.`);
      }
      track(tool, options);
      return undefined;
    },
  };
  doc.modelContext = mock;
  nav.modelContext = mock;
  mode.set('mock');
}

/** Zwraca `false`, gdy przegladarka nie pozwala podmienic metody - panel nie zobaczy wtedy narzedzi. */
function wrapNativeRegisterTool(native: ModelContext): boolean {
  const original = native.registerTool.bind(native);
  try {
    native.registerTool = (tool, options) => {
      // Najpierw przegladarka - jesli odrzuci narzedzie (np. duplikat nazwy), nie sledzimy go.
      const result = original(tool, options);
      track(tool, options);
      return result;
    };
  } catch {
    return false;
  }
  return native.registerTool !== original;
}

function track(tool: RegisteredTool, options?: RegisterOptions): void {
  tools.update((list) => [...list, tool]);
  // Angular przekazuje AbortSignal powiazany z DestroyRef injectora - stad automatyczne sprzatanie.
  options?.signal?.addEventListener(
    'abort',
    () => tools.update((list) => list.filter((registered) => registered !== tool)),
    { once: true },
  );
}

/** Wywoluje narzedzie tak, jak zrobilby to agent. Uzywane przez panel /webmcp. */
export async function callRegisteredTool(name: string, args: unknown): Promise<unknown> {
  const tool = tools().find((registered) => registered.name === name);
  if (!tool) {
    throw new Error(`WebMCP: nie znaleziono narzedzia "${name}".`);
  }

  const controller = new AbortController();
  return await tool.execute(args as never, { signal: controller.signal });
}

/** Tylko dla testow: usuwa `modelContext` z dokumentu i nawigatora oraz czysci stan. */
export function resetModelContextForTests(): void {
  delete (document as Document & ModelContextHost).modelContext;
  delete (navigator as Navigator & ModelContextHost).modelContext;
  tools.set([]);
  mode.set('none');
}
