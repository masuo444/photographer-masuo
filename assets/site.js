// 共通スクリプト：スクロール表示・スマホメニュー・固定ボタン
(() => {
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
  document.querySelectorAll('.rv').forEach(el => io.observe(el));

  const drawer = document.getElementById('drawer');
  const menuBtn = document.getElementById('menuBtn');
  if (drawer && menuBtn) {
    const set = open => { drawer.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', open); document.body.style.overflow = open ? 'hidden' : ''; };
    menuBtn.addEventListener('click', () => set(true));
    document.getElementById('drawerClose').addEventListener('click', () => set(false));
    drawer.querySelectorAll('a').forEach(a => a.addEventListener('click', () => set(false)));
  }

  // 申込みエリア（#contact）が見えている間はスマホ固定ボタンを隠す
  const sticky = document.getElementById('stickyCta');
  const cta = document.getElementById('contact');
  if (sticky && cta) new IntersectionObserver(es => es.forEach(e => sticky.classList.toggle('hide', e.isIntersecting)), { threshold: 0.2 }).observe(cta);
})();
