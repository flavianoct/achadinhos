import { opcoesDeGrupo } from './grupos-do-site.ts';
import type { Config } from './config.ts';

/** Os cinco destinos do site, com desenho: a barra de baixo no celular, igual no blog e na página de hoje. */
export function barraDoCelular(config: Config, atual: string, tem: { precos: boolean; guias: boolean }): string {
  const d = (caminho: string) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${caminho}</svg>`;
  const todos: Array<[boolean, string, string, string]> = [
    [true, 'index.html', 'Início', d('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>')],
    [Boolean(config.blog.url), 'bio.html', 'Hoje', d('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>')],
    [tem.precos, 'precos.html', 'Preços', d('<path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/>')],
    [tem.guias, 'guias.html', 'Guias', d('<path d="M9 6h12M9 12h12M9 18h12"/><path d="M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2"/>')],
    [opcoesDeGrupo(config).length > 0, 'grupos.html', 'Grupos', d('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>')],
  ];
  return `<nav class="barra" aria-label="Atalhos">${todos.filter(([mostra]) => mostra).map(([, arquivo, nome, desenho]) => `<a href="${arquivo}"${arquivo === atual ? ' aria-current="page"' : ''}>${desenho}<span>${nome}</span></a>`).join('')}</nav>`;
}

/** Só no celular. Usa as variáveis --cartao, --borda, --suave, --cor e --cor-texto da página. */
export const ESTILO_DA_BARRA = `.barra{display:none}
@media (max-width:700px){body{padding-bottom:calc(68px + env(safe-area-inset-bottom))}
.barra{position:fixed;z-index:15;left:0;right:0;bottom:0;display:flex;gap:4px;padding:6px 8px calc(6px + env(safe-area-inset-bottom));background:var(--cartao);border-top:1px solid var(--borda);box-shadow:0 -6px 20px rgba(18,18,20,.07)}
.barra a{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:52px;border-radius:14px;color:var(--suave);font-size:.75rem;font-weight:600;text-decoration:none}.barra a[aria-current]{color:var(--cor-texto);background:var(--cor)}}`;
