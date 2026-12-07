// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cadence } from '../../supabase/functions/_shared/aiAgent/cadence';

// Henrique, 05/12/2026: a lista de categorias foi cortada no meio ("... Energia," | "Internet) ou crio ...").
const caso = 'Não tenho a categoria "manutenção". Pela descrição, sugiro "Manutenção das quadras". Uso essa, uma destas (Manutenção predial, Material de limpeza, Aluguel, Contabilidade, Divulgação, Material esportivo (bolas, redes), Outras despesas, Salários e encargos, Tarifas bancárias, Água, Sistemas, Torneios e eventos, Energia, Internet) ou crio "manutenção" como categoria nova?';

describe('cadência: frase longa', () => {
  it('não corta lista entre parênteses', () => {
    const bolhas = cadence([caso]).map((b) => b.text);
    for (const b of bolhas) {
      const abertos = (b.match(/\(/g) ?? []).length, fechados = (b.match(/\)/g) ?? []).length;
      expect(abertos).toBe(fechados);
    }
    expect(bolhas.join(' ')).toContain('Energia, Internet)');
  });
  it('prefere fim de frase a vírgula', () => {
    const texto = `${'Primeira parte longa com detalhes, '.repeat(6)}fim da frase. ${'Segunda parte que continua, '.repeat(5)}acabou.`;
    expect(cadence([texto])[0].text.endsWith('fim da frase.')).toBe(true);
  });
});
