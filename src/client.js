/* Hextoum client — progressive enhancement only. All content is pre-rendered HTML. */
(function () {
'use strict';
var $ = function (s) { return document.querySelector(s); };

// nav
var nav = $('#nav'), lk = $('#lk'), bg = $('#burger');
addEventListener('scroll', function () { nav.classList.toggle('s', scrollY > 10); }, { passive: true });
bg.onclick = function () {
  var o = lk.classList.toggle('o');
  bg.setAttribute('aria-expanded', o);
};
lk.querySelectorAll('a').forEach(function (a) {
  a.addEventListener('click', function () {
    lk.classList.remove('o');
    bg.setAttribute('aria-expanded', false);
  });
});

// reveal
if ('IntersectionObserver' in window) {
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    });
  }, { threshold: .08 });
  document.querySelectorAll('.rv').forEach(function (e) { io.observe(e); });
} else {
  document.querySelectorAll('.rv').forEach(function (e) { e.classList.add('in'); });
}

// pipeline tabs
var nodes = document.querySelectorAll('.rail .node');
function pick(i) {
  nodes.forEach(function (n, k) { n.setAttribute('aria-selected', k === i); });
  document.querySelectorAll('.step').forEach(function (p, k) { p.classList.toggle('on', k === i); });
}
nodes.forEach(function (n, i) {
  ['mouseenter', 'focus', 'click'].forEach(function (ev) { n.addEventListener(ev, function () { pick(i); }); });
});

// lattice canvas
(function(){
  var cv = document.getElementById('lat'), ctx = cv.getContext('2d');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var nodes = [], W = 0, H = 0, px = -9999, py = -9999, raf = 0, R = 132, PR = 150;
  function build(){
    var r = cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height; cv.width = W * d; cv.height = H * d; ctx.setTransform(d,0,0,d,0,0);
    var n = Math.max(16, Math.min(44, Math.round(W * H / 17000))); nodes = [];
    for (var i = 0; i < n; i++) nodes.push({x: Math.random()*W, y: Math.random()*H, vx: (Math.random()*2-1)*.12, vy: (Math.random()*2-1)*.12, r: .9+Math.random()*1.5, v: i%6===5});
    draw();
  }
  function draw(){
    ctx.clearRect(0,0,W,H);
    for (var i = 0; i < nodes.length; i++) for (var j = i+1; j < nodes.length; j++){
      var a = nodes[i], b = nodes[j], dist = Math.hypot(a.x-b.x, a.y-b.y);
      if (dist < R){ ctx.strokeStyle = 'rgba(212,255,0,' + ((1-dist/R)*.16) + ')'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke(); }
    }
    nodes.forEach(function(n){
      var near = Math.hypot(n.x-px, n.y-py) < PR;
      ctx.fillStyle = near ? '#D4FF00' : n.v ? 'rgba(139,92,246,.85)' : 'rgba(226,226,226,.55)';
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r*(near?2.2:1), 0, 6.2832); ctx.fill();
    });
  }
  function tick(){
    nodes.forEach(function(n){ n.x += n.vx; n.y += n.vy; if (n.x<0||n.x>W) n.vx *= -1; if (n.y<0||n.y>H) n.vy *= -1; });
    draw(); raf = requestAnimationFrame(tick);
  }
  function move(e){
    var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (x<0||y<0||x>r.width||y>r.height){ px = py = -9999; } else { px = x; py = y; }
    if (reduce) draw();
  }
  var t; function rs(){ clearTimeout(t); t = setTimeout(build, 120); }
  addEventListener('pointermove', move); addEventListener('resize', rs);
  build(); if (!reduce) raf = requestAnimationFrame(tick);
  addEventListener('pagehide', function(){ cancelAnimationFrame(raf); removeEventListener('pointermove', move); removeEventListener('resize', rs); });
})();

// contact form
var fm = $('#fm');
if (fm) {
  var rules = {
    n: function (v) { return v.trim().length > 1; },
    e: function (v) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v); },
    m: function (v) { return v.trim().length >= 10; }
  };
  var chk = function (id) {
    var el = $('#' + id), ok = rules[id](el.value), f = el.closest('.f');
    if (ok) f.removeAttribute('data-bad'); else f.setAttribute('data-bad', '');
    return ok;
  };
  Object.keys(rules).forEach(function (id) { $('#' + id).addEventListener('blur', function () { chk(id); }); });
  var sb = $('#sb'), res = $('#res');
  var say = function (cls, text) {
    res.textContent = '';
    var d = document.createElement('div');
    d.className = cls; d.textContent = text; res.appendChild(d);
  };
  fm.addEventListener('submit', function (e) {
    e.preventDefault();
    var ok = Object.keys(rules).map(chk).every(Boolean);
    if (!ok) { fm.querySelector('[data-bad] input,[data-bad] textarea').focus(); return; }
    var label = sb.textContent;
    sb.disabled = true; sb.textContent = fm.dataset.opening;
    res.textContent = '';
    var payload = {
      name: $('#n').value.trim(), email: $('#e').value.trim(), company: $('#c').value.trim(),
      type: $('#p').selectedOptions[0].textContent, budget: $('#b').value, message: $('#m').value.trim(),
      website: $('#w').value, lang: document.documentElement.lang
    };
    var mailFallback = function () {
      var body = 'Name: ' + payload.name + '\nEmail: ' + payload.email + '\nCompany: ' + payload.company +
        '\nProject: ' + payload.type + '\nBudget: ' + payload.budget + '\n\n' + payload.message;
      location.href = 'mailto:' + fm.dataset.mail + '?subject=' + encodeURIComponent('Project brief — ' + payload.name) +
        '&body=' + encodeURIComponent(body);
      say('ok', fm.dataset.fallback);
    };
    fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) {
        if (r.ok) { say('ok', fm.dataset.ok); fm.reset(); return; }
        if (r.status === 400 || r.status === 422) return r.json().then(function (j) { say('ok', j.error || 'Invalid input'); });
        mailFallback();
      })
      .catch(mailFallback)
      .then(function () { sb.disabled = false; sb.textContent = label; });
  });
}
})();
