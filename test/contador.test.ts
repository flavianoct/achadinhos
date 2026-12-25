import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { paginaDeConfigurar } from '../src/exportar.ts';
import { scriptDoContador } from '../src/contador.ts';

function abrir(host: string) {
  const envios: URL[] = [];
  const ouvintes: Record<string, (e: unknown) => void> = {};
  const js = scriptDoContador('matapreco', 'https://matapreco.com.br/').replace(/<\/?script>/g, '');
  vm.runInNewContext(js, {
    navigator: { sendBeacon: (u: string) => envios.push(new URL(u)) },
    location: { hostname: host, pathname: '/bio.html', search: '?q=segredo' },
    screen: { width: 375 },
    document: { title: 'Ofertas', referrer: 'https://l.instagram.com/', visibilityState: 'visible', addEventListener: (n: string, f: (e: unknown) => void) => { ouvintes[n] = f; } },
  });
  const clicar = (a: object) => ouvintes.click!({ type: 'click', target: { closest: () => a } });
  return { envios, clicar };
}
const cartao = { querySelector: () => ({ textContent: ' Fone JBL ' }) };

test('contador: conta a visita e os toques de loja e grupo, e ignora os outros links', () => {
  const { envios, clicar } = abrir('matapreco.com.br');
  assert.equal(envios[0]!.host, 'matapreco.goatcounter.com');
  assert.equal(envios[0]!.searchParams.get('p'), '/bio.html');
  assert.equal(envios[0]!.searchParams.get('q'), null, 'o que a pessoa digitou na busca não sai do site');
  clicar({ rel: 'sponsored nofollow', hostname: 's.shopee.com.br', pathname: '/x', closest: () => cartao });
  clicar({ rel: 'noopener', hostname: 'chat.whatsapp.com', pathname: '/x', closest: () => cartao });
  clicar({ rel: '', hostname: 'matapreco.com.br', pathname: '/guias.html', closest: () => cartao });
  assert.deepEqual(envios.slice(1).map((u) => [u.searchParams.get('p'), u.searchParams.get('e')]), [
    ['loja/bio.html | Fone JBL', 'true'],
    ['grupo/bio.html | grupo do WhatsApp | Fone JBL', 'true'],
  ]);
});

test('contador: não conta fora do site, sem conta não existe, e nunca entra na página de configurar', () => {
  assert.equal(abrir('localhost').envios.length, 0);
  assert.equal(scriptDoContador('', 'https://matapreco.com.br/'), '');
  assert.doesNotMatch(paginaDeConfigurar(), /goatcounter/);
});
