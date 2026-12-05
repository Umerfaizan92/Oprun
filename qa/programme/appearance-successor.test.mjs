import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {JSDOM} from 'jsdom';

const app=readFileSync(new URL('../../saas/app.js',import.meta.url),'utf8');
const tokens=readFileSync(new URL('../../saas/ds/tokens.css',import.meta.url),'utf8');
const start=app.indexOf('const appearanceModes =');
const end=app.indexOf('function closeSidebar()',start);
const initialization=app.slice(start,end);

function appearance(t,{saved,systemDark=false,icons=true}={}) {
  const markup=icons?'<svg class="theme-icon"><use href="#fixture"></use></svg>':'';
  const dom=new JSDOM(`<button class="theme-toggle">${markup}</button><button class="theme-toggle"></button>`,
    {url:'http://127.0.0.1/',runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const {window}=dom;
  const {document}=window;
  const preference=new window.EventTarget();
  preference.matches=systemDark;
  window.matchMedia=query=>{
    assert.equal(query,'(prefers-color-scheme: dark)');
    return preference;
  };
  window.$=selector=>document.querySelector(selector);
  window.$$=selector=>document.querySelectorAll(selector);
  window.HTMLDialogElement.prototype.showModal=function(){ this.open=true; };
  if(saved)window.localStorage.setItem('foai-theme',saved);
  window.eval(initialization);
  return {
    document, storage:window.localStorage,
    system(dark){ preference.matches=dark; preference.dispatchEvent(new window.Event('change')); },
    choose(mode,nextControl=0){
      document.querySelectorAll('.theme-toggle')[nextControl].click();
      const dialog=document.querySelector('dialog[open]');
      assert.ok(dialog);
      const input=dialog.querySelector(`input[value="${mode}"]`);
      input.checked=true;
      input.dispatchEvent(new window.Event('change',{bubbles:true}));
    },
  };
}
test('complete appearance initialization supports multiple controls and optional icons',t=>{
  assert.ok(start>=0 && end>start);
  const a=appearance(t);
  assert.equal(a.document.documentElement.dataset.theme,'light');
  assert.deepEqual([...a.document.querySelectorAll('.theme-toggle')].map(control=>control.getAttribute('aria-label')),['Appearance','Appearance']);
  a.system(true);
  assert.equal(a.document.documentElement.dataset.theme,'dark');
  assert.equal(a.document.querySelector('.theme-icon use').getAttribute('href'),'#i-sun');
  a.choose('light',1);
  assert.equal(a.storage.getItem('foai-theme'),'light');
  a.system(false);
  a.system(true);
  assert.equal(a.document.documentElement.dataset.theme,'light');
  const reload=appearance(t,{saved:a.storage.getItem('foai-theme'),systemDark:true,icons:false});
  assert.equal(reload.document.documentElement.dataset.theme,'light');
  reload.choose('dark');
  assert.equal(reload.document.documentElement.dataset.theme,'dark');
  assert.equal(reload.storage.getItem('foai-theme'),'dark');
  reload.choose('system',1);
  reload.system(false);
  assert.equal(reload.document.documentElement.dataset.theme,'light');
  assert.equal(reload.storage.getItem('foai-theme'),'system');
});

test('Signature default token values are distinct in the approved palettes',()=>{
  assert.match(tokens.split(':root[data-theme="light"]')[0],/--sp-gold:\s*#e6b455\b/i);
  assert.match(tokens.slice(tokens.indexOf(':root[data-theme="light"]')),/--sp-gold:\s*#9a6b16\b/i);
});
