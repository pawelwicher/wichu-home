import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  RegisteredTool,
  callRegisteredTool,
  installModelContext,
  modelContextMode,
  registeredTools,
  resetModelContextForTests,
} from './model-context';
import { provideLinkWebMcpTools } from './link-tools';

const TOOL_NAMES = ['listLinkCategories', 'searchLinks', 'openLink'];

function bootstrapTools(): void {
  TestBed.configureTestingModule({ providers: [provideLinkWebMcpTools()] });
  // Wymusza utworzenie environment injectora, a wraz z nim rejestracje narzedzi.
  TestBed.inject(Injector);
}

describe('narzedzia WebMCP', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    resetModelContextForTests();
  });

  describe('w trybie atrapy', () => {
    beforeEach(() => {
      installModelContext();
      bootstrapTools();
    });

    it('instaluje atrape, gdy przegladarka nie ma WebMCP', () => {
      expect(modelContextMode()).toBe('mock');
    });

    it('rejestruje narzedzia w modelContext', () => {
      expect(registeredTools().map((tool) => tool.name)).toEqual(TOOL_NAMES);
    });

    it('listLinkCategories zwraca kategorie', async () => {
      const result = (await callRegisteredTool('listLinkCategories', {})) as string;
      expect(result).toContain('Finanse i bankowosc');
    });

    it('searchLinks znajduje link po nazwie', async () => {
      const result = (await callRegisteredTool('searchLinks', { query: 'mbank' })) as string;
      expect(result).toContain('https://online.mbank.pl/pl/Login');
      expect(result).toContain('[Finanse i bankowosc]');
    });

    it('searchLinks ignoruje polskie znaki diakrytyczne', async () => {
      const result = (await callRegisteredTool('searchLinks', { query: 'wroclaw' })) as string;
      expect(result).toContain('Radio Wroc');
    });

    it('searchLinks zaweza wyniki przez category', async () => {
      const result = (await callRegisteredTool('searchLinks', { query: 'http', category: 'Muzyka' })) as string;
      expect(result).toContain('YouTube Music');
      expect(result).not.toContain('mBank');
    });

    it('searchLinks respektuje maxResults', async () => {
      const result = (await callRegisteredTool('searchLinks', { query: 'http', maxResults: 3 })) as string;
      expect(result).toContain('(...');
    });

    it('searchLinks odrzuca bledny typ argumentu', async () => {
      await expectAsync(callRegisteredTool('searchLinks', { query: 42 })).toBeRejectedWithError(/niepustym tekstem/);
    });

    it('openLink zglasza nieznana nazwe', async () => {
      const result = (await callRegisteredTool('openLink', { label: 'nie-ma-takiego' })) as string;
      expect(result).toContain('Nie znaleziono');
    });

    it('openLink otwiera karte bez dostepu do opener', async () => {
      const tab = { opener: window, location: { href: '' } };
      const open = spyOn(window, 'open').and.returnValue(tab as unknown as Window);

      const result = (await callRegisteredTool('openLink', { label: 'mBank' })) as string;

      expect(open).toHaveBeenCalledWith('about:blank', '_blank');
      expect(tab.opener).toBeNull();
      expect(tab.location.href).toBe('https://online.mbank.pl/pl/Login');
      expect(result).toContain('Otwarto "mBank"');
    });

    it('openLink zglasza blokade okna', async () => {
      spyOn(window, 'open').and.returnValue(null);

      const result = (await callRegisteredTool('openLink', { label: 'mBank' })) as string;

      expect(result).toContain('zablokowala');
      expect(result).toContain('https://online.mbank.pl/pl/Login');
    });
  });

  describe('w trybie WebMCP przegladarki', () => {
    let nativeTools: RegisteredTool[];

    beforeEach(() => {
      nativeTools = [];
      // Udaje prawdziwe WebMCP dostarczane przez przegladarke.
      (document as Document & { modelContext?: unknown }).modelContext = {
        registerTool: (tool: RegisteredTool) => {
          nativeTools.push(tool);
        },
      };
      installModelContext();
      bootstrapTools();
    });

    it('nie podmienia prawdziwego modelContext atrapa', () => {
      expect(modelContextMode()).toBe('browser');
    });

    it('rejestruje narzedzia w przegladarce', () => {
      expect(nativeTools.map((tool) => tool.name)).toEqual(TOOL_NAMES);
    });

    it('udostepnia te same narzedzia panelowi', async () => {
      expect(registeredTools().map((tool) => tool.name)).toEqual(TOOL_NAMES);
      const result = (await callRegisteredTool('searchLinks', { query: 'mbank' })) as string;
      expect(result).toContain('https://online.mbank.pl/pl/Login');
    });

    it('usuwa narzedzia z panelu po zniszczeniu injectora', () => {
      TestBed.resetTestingModule();
      expect(registeredTools()).toEqual([]);
    });
  });
});
