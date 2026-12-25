/**
 * Contador de visitas do blog (GoatCounter). O código é nosso e fica na própria página: nenhum JavaScript de fora roda no site.
 * Só ENVIA a contagem: página, título, de onde a pessoa veio, largura da tela, e os toques nos botões de loja e de grupo.
 * Não usa cookies. Nunca entra em configurar.html nem em painel.html, onde o dono digita a senha.
 */
const SCRIPT = String.raw`(function(){
  var fim='https://CONTA.goatcounter.com/count', n=navigator;
  if(location.hostname.replace(/^www\./,'')!=='SITE')return;
  var pagina=location.pathname.replace(/index\.html$/,''), titulo=document.title;
  // Os posts diários entram juntos, por assunto: a data no nome da página confundia com o dia da visita.
  var diario=/^\/post-\d{4}-\d\d-\d\d-?(.*?)(\.html)?$/.exec(pagina);
  if(diario){pagina='/ofertas-do-dia/'+(diario[1]||'geral');titulo=titulo.replace(/ (em|de) \d\d\/\d\d\/\d{4}/,'');}
  function envia(p,t,e){
    var d={p:p,t:t,s:screen.width,b:n.webdriver?153:0,rnd:Math.random().toString(36).slice(2,7)};
    if(e)d.e='true';else{d.r=document.referrer;if(/[?&]utm_/.test(location.search))d.q=location.search;}
    var u=fim+'?'+Object.keys(d).filter(function(k){return d[k]!=='';}).map(function(k){return k+'='+encodeURIComponent(d[k]);}).join('&');
    try{if(n.sendBeacon&&n.sendBeacon(u))return;}catch(x){}
    new Image().src=u;
  }
  function visita(){envia(pagina,titulo);}
  if(document.visibilityState==='hidden')document.addEventListener('visibilitychange',visita,{once:true});else visita();
  function toque(ev){
    if(ev.type==='auxclick'&&ev.button!==1)return;
    var a=ev.target.closest&&ev.target.closest('a[href]');if(!a)return;
    var loja=/sponsored/.test(a.rel), h=a.hostname, tipo=h==='chat.whatsapp.com'?'grupo do WhatsApp':/(^|\.)whatsapp\.com$/.test(h)&&/^\/channel/.test(a.pathname)?'canal do WhatsApp':h==='t.me'?'Telegram':'';
    if(!loja&&!tipo)return;
    var c=a.closest('li,article,tr,section'), nome=c&&c.querySelector('h2,h3,.titulo,.escolha-nome,td a');
    nome=(nome?nome.textContent:titulo).trim().slice(0,80);
    envia((loja?'loja':'grupo')+pagina+' | '+(tipo?tipo+' | ':'')+nome,(loja?'Ver na loja: ':'Entrar: ')+nome,true);
  }
  document.addEventListener('click',toque);document.addEventListener('auxclick',toque);
})();`;

/** A tag pronta, ou vazio quando não há conta (BLOG_CONTADOR) ou endereço do site. */
export function scriptDoContador(conta: string, urlDoSite: string): string {
  if (!/^[a-z0-9-]+$/.test(conta) || !URL.canParse(urlDoSite)) return '';
  const site = new URL(urlDoSite).hostname.replace(/^www\./, '');
  return `<script>${SCRIPT.replace('CONTA', conta).replace('SITE', site)}</script>\n`;
}
