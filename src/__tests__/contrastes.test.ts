import { theme as antd } from 'antd';
import { describe, expect, it } from 'vitest';
import { theme } from '@/components/providers';

/** E10 : étiquettes, avis et liens lisibles (4,5:1 au moins), calculés sur les jetons réels du thème. */
describe('contrastes du thème', () => {
  const jetons = antd.getDesignToken(theme) as unknown as Record<string, string>;
  const luminance = (hex: string) => {
    const [r, v, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * v! + 0.0722 * b!;
  };
  const contraste = (a: string, b: string) => {
    const [clair, fonce] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (clair! + 0.05) / (fonce! + 0.05);
  };
  it.each(['blue', 'purple', 'cyan', 'green', 'magenta', 'pink', 'red', 'orange', 'yellow', 'volcano', 'geekblue', 'lime', 'gold'])('étiquette « %s » : au moins 4,5:1', (c) => {
    // « gold7 » et « gold-7 » : deux noms, une seule variable CSS
    for (const texte of [`${c}7`, `${c}-7`]) expect(contraste(jetons[texte]!, jetons[`${c}1`]!)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(['Success', 'Info', 'Error', 'Warning'])('étiquette, avis et texte d’état « %s » : au moins 4,5:1, lien compris', (e) => {
    expect(contraste(jetons[`color${e}`]!, jetons[`color${e}Bg`]!)).toBeGreaterThanOrEqual(4.5);
    expect(contraste(jetons[`color${e}`]!, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contraste(jetons.colorLink!, jetons[`color${e}Bg`]!)).toBeGreaterThanOrEqual(4.5);
  });
});
