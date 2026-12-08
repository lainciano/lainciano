/** Chaves de localStorage da experiência (versão no sufixo). */
export const STORAGE_KEYS = {
  reading: "lainciano:leitura:v1",
  sound: "lainciano:som:v1",
  volume: "lainciano:volume:v1",
  relics: "lainciano:reliquias:v1",
  explorer: "lainciano:explorador:v1",
  game: "lainciano:jogo:v1",
} as const;

/** Aplica data-reading antes da pintura, evitando piscar efeitos para quem usa modo leitura. */
export const READING_BOOT_SCRIPT = `try{var p=localStorage.getItem("${STORAGE_KEYS.reading}");var r=matchMedia("(prefers-reduced-motion: reduce)").matches;document.documentElement.dataset.reading=(p==="on"||(p!=="off"&&r))?"on":"off"}catch(e){document.documentElement.dataset.reading="off"}`;

const BOT_UA = "bot|crawl|spider|slurp|lighthouse|headless|inspectiontool|facebookexternalhit|preview";

/** Aba que já viu a entrada (o computador da portaria): uma vez por aba, decisão do dono de 07/12. */
export const ENTRADA_SEEN_KEY = "lainciano:entrada:v1";

/**
 * Abre a entrada (spec 2026-12-07-entrada-tela-design §5) antes da hidratação: o `<dialog id="entrada">` com a
 * imagem leve já vem no HTML. Só em `/`, uma vez por aba. Nunca para robô/webdriver, link direto do jogo
 * (`?jogo=`), `?entrada=0`, modo leitura ou aparelho fraco (≤ 2 GB, ≤ 2 núcleos ou economia de dados).
 * `?entrada=1` força a abertura (e2e e fotos), passando por cima de tudo menos do modo leitura.
 * Roda depois do READING_BOOT_SCRIPT e marca `data-entrada="open"`.
 */
export const ENTRADA_BOOT_SCRIPT = `try{var q=new URLSearchParams(location.search),f=q.get("entrada"),n=navigator,c=n.connection||{},d=document.documentElement;if(location.pathname==="/"&&d.dataset.reading!=="on"&&f!=="0"&&(f==="1"||(!sessionStorage.getItem("${ENTRADA_SEEN_KEY}")&&!q.has("jogo")&&!(n.webdriver||/${BOT_UA}/i.test(n.userAgent))&&!((n.deviceMemory&&n.deviceMemory<=2)||(n.hardwareConcurrency&&n.hardwareConcurrency<=2)||c.saveData)))){var e=document.getElementById("entrada");if(e&&typeof e.showModal==="function"){e.showModal();d.dataset.entrada="open";["300 1em Barlow Condensed","400 1em Barlow Condensed","500 1em Barlow Condensed","600 1em Barlow Condensed","400 1em JetBrains Mono","500 1em JetBrains Mono","600 1em Caveat"].forEach(function(t){document.fonts.load(t).catch(function(){})})}}}catch(x){}`;
