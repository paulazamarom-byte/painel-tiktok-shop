/* Extra da Zamaro (fora do modelo do curso): põe o botão "Lives" no menu do painel.
   Não mexe em nada do painel: só acrescenta um link para lives.html, antes de "Importar".
   Depois de atualizar o painel, recoloque no index.html, logo depois de app.js:  <script src="extra.js"></script> */
(() => {
  const ICONE = '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="M16 10.5l5-3v9l-5-3"/><circle cx="7.5" cy="10" r="1.2"/></svg>';
  function colocar() {
    const nav = document.getElementById("menuItens");
    if (!nav || nav.querySelector(".menu-lives")) return;
    const a = document.createElement("a");
    a.href = "lives.html"; a.className = "menu-item menu-lives"; a.dataset.dica = "Lives";
    a.style.textDecoration = "none";
    a.innerHTML = ICONE + '<span class="rotulo">Lives</span>';
    const imp = nav.querySelector('[data-tela="importar"]');
    nav.insertBefore(a, imp || null);
  }
  const ligar = () => { const nav = document.getElementById("menuItens"); if (!nav) return; new MutationObserver(colocar).observe(nav, { childList: true }); colocar(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ligar); else ligar();
})();
