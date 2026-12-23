// Регрессионные проверки emptybowl.kz. Запуск: npm test   (или BASE=https://emptybowl.kz/ npm test — против живого сайта)
// Заявки НЕ отправляются: адрес Google-таблицы подменён, WhatsApp и плееры заблокированы.
import { chromium } from 'playwright-core'; import assert from 'node:assert/strict';
import { serve } from './server.mjs';
const local = process.env.BASE ? null : await serve();
const BASE = process.env.BASE || local.url;
const browser = await chromium.launch({ channel: 'chrome' });
const M = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }, D = { viewport: { width: 1440, height: 900 } };
const FORM = /script\.google(usercontent)?\.com/;

async function open(opt = D, { query = '', form = 'ok' } = {}) {
  const ctx = await browser.newContext({ locale: 'ru-RU', ...opt }), page = await ctx.newPage();
  const s = { page, ctx, errors: [], bad: [], ext: [], posts: [], wa: [] };
  page.on('pageerror', e => s.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|cloudflareinsights/.test(m.text() + m.location().url)) s.errors.push(m.text()); });
  page.on('response', r => { if (r.status() >= 400) s.bad.push(r.status() + ' ' + r.url()); });
  await ctx.route(u => u.origin !== new URL(BASE).origin, r => {
    const q = r.request(), url = q.url();
    if (FORM.test(url)) {
      s.posts.push(JSON.parse(q.postData() || '{}'));
      return form === 'ok' ? new Promise(k => setTimeout(k, 300)).then(() => r.fulfill({ json: { ok: true, id: 'EB-TEST' }, headers: { 'access-control-allow-origin': '*' } })) : r.fulfill({ status: 500, body: 'x' });
    }
    if (/wa\.me/.test(url)) { s.wa.push(url); return r.fulfill({ body: 'wa' }); }
    s.ext.push(url); return /youtube|yandex/.test(url) ? r.fulfill({ contentType: 'text/html', body: 'player' }) : r.abort();
  });
  await page.goto(BASE + query, { waitUntil: 'load' }); await page.waitForSelector('#h1');
  return s;
}
const scrollAll = page => page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo({ top: y, behavior: 'instant' }); await new Promise(r => setTimeout(r, 40)); } });
const noOverflow = async p => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'горизонтальная прокрутка');
const fill = async p => { await p.fill('#f-name', 'Тест Тестов'); await p.fill('#f-phone', '87011234567'); await p.check('#f-consent'); };

const T = {
  'Телефон: страница без ошибок, 404 и горизонтальной прокрутки': async () => {
    const s = await open(M); await scrollAll(s.page); await noOverflow(s.page);
    assert.deepEqual(s.errors, []); assert.deepEqual(s.bad, []);
    assert.equal(await s.page.locator('h1').count(), 1); assert.equal(await s.page.locator('main').count(), 1);
    assert.ok(!/\{\{|\[ВСТАВИТЬ|undefined|NaN/.test(await s.page.innerText('#dc-root')), 'в тексте остались заглушки');
  },
  'Компьютер: страница без ошибок и битых картинок': async () => {
    const s = await open(D); await scrollAll(s.page); await noOverflow(s.page); await s.page.waitForTimeout(500);
    assert.deepEqual(s.errors, []); assert.deepEqual(s.bad, []);
    assert.deepEqual(await s.page.evaluate(() => [...document.images].filter(i => i.complete && !i.naturalWidth && i.currentSrc).map(i => i.src)), []);
  },
  'Ширины 320–1920: ничего не вылезает (ru и kk)': async () => {
    await Promise.all(['', '?lang=kk'].map(async q => { const s = await open(D, { query: q });
      for (const w of [320, 360, 414, 768, 1024, 1101, 1280, 1920]) { await s.page.setViewportSize({ width: w, height: 800 }); await s.page.waitForTimeout(60); await noOverflow(s.page).catch(() => assert.fail('вылезает на ширине ' + w + ' ' + q)); } }));
  },
  'Язык: ru → kk → ru меняет текст, title, canonical, адрес': async () => {
    const s = await open(D), p = s.page, st = () => p.evaluate(() => [document.documentElement.lang, document.title, document.querySelector('link[rel=canonical]').href, location.search, document.querySelector('#h1').innerText]);
    const ru = await st(); await p.click('header button[lang=kk]:visible'); await p.waitForTimeout(150); const kk = await st();
    assert.equal(kk[0], 'kk'); assert.match(kk[2], /lang=kk/); assert.equal(kk[3], '?lang=kk'); assert.notEqual(kk[1], ru[1]); assert.notEqual(kk[4], ru[4]);
    await p.click('header button[lang=ru]:visible'); await p.waitForTimeout(150); assert.deepEqual(await st(), ru); assert.deepEqual(s.errors, []);
  },
  'Даты 4–7 февраля 2027 одинаковы везде': async () => {
    const s = await open(D); assert.match(await s.page.innerText('#top'), /4–7/);
    const ld = JSON.parse(await s.page.textContent('script[type="application/ld+json"]'))['@graph'], ev = ld.find(x => x['@type'] === 'Event');
    assert.match(ev.startDate, /^2027-02-04/); assert.match(ev.endDate, /^2027-02-07/);
    for (const f of ['pustaya-chasha-astana.ics', 'bos-kese-astana.ics']) { const t = await (await s.page.request.get(BASE + f)).text(); assert.match(t, /DTSTART[^\n]*20270204/); assert.match(t, /DTEND[^\n]*20270207/); }
  },
  'SEO: по одному title, description, canonical; FAQ, sitemap, robots': async () => {
    const s = await open(D); const c = q => s.page.locator(q).count();
    for (const q of ['head > title', 'meta[name=description]', 'link[rel=canonical]', 'script[type="application/ld+json"]']) assert.equal(await c(q), 1, q);
    const faq = JSON.parse(await s.page.textContent('script[type="application/ld+json"]'))['@graph'].find(x => x['@type'] === 'FAQPage').mainEntity.length;
    assert.equal(await c('[id^=faq-], button[aria-controls^=faq-]') > 0, true); assert.ok(faq >= 10);
    assert.equal((await s.page.request.get(BASE + 'sitemap.xml')).status(), 200); assert.match(await (await s.page.request.get(BASE + 'robots.txt')).text(), /Sitemap:/i);
  },
  'Скорость: шаблонные адреса не запрашиваются, движок свой, плеер один': async () => {
    const seen = [], ctx = await browser.newContext(M), p = await ctx.newPage(); p.on('request', r => seen.push(r.url()));
    await ctx.route(/youtube|yandex/, r => r.fulfill({ contentType: 'text/html', body: '' }));
    await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(2500);
    assert.deepEqual(seen.filter(u => /%7B|\{\{|unpkg|jsdelivr|fonts\.g/.test(u)), []);
    assert.equal(seen.filter(u => u === BASE).length, 1, 'страница скачана дважды');
    assert.equal(seen.filter(u => /youtube/.test(u)).length, 1, 'на первом экране должен быть ровно один плеер');
  },
  'Видео: отзыв стартует сам, остальные — когда до них долистали': async () => {
    const s = await open(D), p = s.page; await p.waitForFunction(() => [...document.querySelectorAll('iframe[data-hero]')].filter(f => f.getAttribute('src')).length === 1);
    assert.match(await p.locator('iframe[data-hero][src]').getAttribute('src'), /autoplay=1&mute=1/);
    const f = p.locator('.eb-report-vid iframe'); assert.equal(await f.getAttribute('src'), null);
    await f.scrollIntoViewIfNeeded(); await p.waitForFunction(() => document.querySelector('.eb-report-vid iframe').getAttribute('src'), null, { timeout: 4000 });
  },
  'Карусель: едет на экране и останавливается вне его': async () => {
    const s = await open(D), p = s.page, x = () => p.evaluate(() => document.querySelector('.eb-marq-wrap').scrollLeft);
    await p.mouse.move(5, 5); await p.locator('.eb-marq-wrap').scrollIntoViewIfNeeded(); const a = await x();
    await p.waitForFunction(v => document.querySelector('.eb-marq-wrap').scrollLeft > v + 20, a, { timeout: 5000 }).catch(() => assert.fail('карусель стоит'));   // на медленной машине старт занимает до пары секунд
    await p.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' })); let b, n = await x(), t = 0;
    do { b = n; await p.waitForTimeout(500); n = await x(); } while (n !== b && ++t < 10); assert.equal(n, b, 'карусель работает вне экрана');
  },
  'Меню на телефоне и якоря': async () => {
    const s = await open(M), p = s.page; await p.click('header button[aria-expanded]'); await p.click('header nav a[href="#price"]:visible'); await p.waitForFunction(() => Math.abs(document.getElementById('price').getBoundingClientRect().top) < 200, null, { timeout: 6000 });
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute('href').slice(1)).filter(i => !document.getElementById(i))), []);
  },
  'FAQ раскрывается': async () => {
    const s = await open(M), p = s.page, b = p.locator('button[aria-controls^=faq-]').nth(3); await b.scrollIntoViewIfNeeded();
    const was = await b.getAttribute('aria-expanded'); await b.click(); await p.waitForTimeout(100); assert.notEqual(await b.getAttribute('aria-expanded'), was);
  },
  'Форма: ошибки и фокус': async () => {
    const s = await open(M), p = s.page, id = () => p.evaluate(() => document.activeElement.id); await p.click('#booking button[type=submit]'); await p.waitForTimeout(100);
    assert.equal(await id(), 'f-name'); await p.fill('#f-name', 'Тест'); await p.fill('#f-phone', '701'); await p.click('#booking button[type=submit]'); await p.waitForTimeout(100); assert.equal(await id(), 'f-phone');
    await p.fill('#f-phone', '+77011234567'); await p.click('#booking button[type=submit]'); await p.waitForTimeout(100); assert.equal(await id(), 'f-consent'); assert.equal(s.posts.length, 0);
  },
  'Телефон: свои и зарубежные номера': async () => {
    const s = await open(D), p = s.page;
    for (const [i, o] of [['87011234567', '+7 (701) 123-45-67'], ['+77011234567', '+7 (701) 123-45-67'], ['87771234567', '+7 (777) 123-45-67'], ['7011234567', '+7 (701) 123-45-67'], ['+996555123456', '+996555123456'], ['+4915112345678', '+4915112345678']]) { await p.fill('#f-phone', ''); await p.locator('#f-phone').pressSequentially(i); assert.equal(await p.inputValue('#f-phone'), o, i); }
  },
  'Форма: отправка один раз, верные данные, переход в WhatsApp': async () => {
    const s = await open(M, { query: '?utm_source=test' }), p = s.page; await fill(p);
    await p.evaluate(() => { const f = document.querySelector('#booking form'); f.requestSubmit(); setTimeout(() => f.requestSubmit(), 60); });
    await p.waitForSelector('#booking [role=status]'); assert.equal(s.posts.length, 1);
    const d = s.posts[0]; assert.equal(d.name, 'Тест Тестов'); assert.equal(d.phone, '+7 (701) 123-45-67'); assert.equal(d.dates, '4–7.02.2027'); assert.equal(d.price, 550000); assert.equal(d.utm_source, 'test');
    await p.waitForURL(/wa\.me/, { timeout: 5000 }); assert.match(decodeURIComponent(s.wa[0]), /Тест Тестов/);
  },
  'Форма: сбой сервера → запасной путь в WhatsApp, черновик цел': async () => {
    const s = await open(D, { form: 'fail' }), p = s.page; await fill(p); await p.click('#booking button[type=submit]'); await p.waitForSelector('#booking [role=alert] a[href*="wa.me"]');
    assert.equal(await p.inputValue('#f-name'), 'Тест Тестов'); await p.reload(); await p.waitForSelector('#f-name'); assert.equal(await p.inputValue('#f-name'), 'Тест Тестов');
  },
  'Окна: политика и календарь открываются и закрываются': async () => {
    const s = await open(D), p = s.page; await p.locator('footer a[data-privacy]').click(); await p.waitForSelector('#eb-privacy'); await p.keyboard.press('Escape'); assert.equal(await p.locator('#eb-privacy').count(), 0);
    await p.locator('a[data-addcal]').first().click(); await p.waitForSelector('#eb-addcal'); assert.match(await p.locator('#eb-addcal a[href*="calendar.google"]').getAttribute('href'), /20270204T110000Z\/20270207T090000Z/);
    await p.keyboard.press('Escape'); assert.equal(await p.locator('#eb-addcal').count(), 0);
  },
};
let fail = 0; const q = Object.entries(T).filter(([n]) => !process.argv[2] || n.includes(process.argv[2]));   // npm test -- Форма
await Promise.all(Array.from({ length: 6 }, async () => { for (let t; (t = q.shift());) try { await t[1](); console.log('✓', t[0]); } catch (e) { fail++; console.log('✗', t[0], '\n   ', String(e.message).slice(0, 600)); } }));
await browser.close(); local?.srv.close(); console.log(fail ? `\nПровалено: ${fail}` : '\nВсе проверки пройдены'); process.exit(fail ? 1 : 0);
