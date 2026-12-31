/* Shared mail UI in both portals; textContent protects messages from HTML/script injection. */
(() => {
  const el = (t, c, text) => {
    const e = document.createElement(t);
    if (c) e.className = c;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const status = key => ({ sent:'Submitted', accepted:'Submitted', opened:'Opened · tracking signal',
    delivery_unknown:'Reconciliation required', reconciliation_required:'Reconciliation required',
    pending_approval:'Pending approval', approved:'Approved · not sent' }[key] ||
    key.replaceAll('_',' ').replace(/^./, c=>c.toUpperCase()));
  class MailCentre {
    constructor(host, { api, base = "/api/saas/mail", can = () => true }) {
      Object.assign(this, { host, api, base, can });
      this.folder = "all";
      this.query = "";
      this.sequence = 0;
      this.dialogs = new Set();
    }
    clear() {
      this.sequence++;
      this.pending = null;
      this.ready = false;
      this.query = "";
      this.folder = "all";
      for (const dialog of this.dialogs) {
        dialog.close();
        dialog.remove();
      }
      this.dialogs.clear();
      this.host.replaceChildren();
      this.host.removeAttribute('aria-busy');
    }
    button(label, fn, primary = false) {
      const b = el(
        "button",
        "portal-button" + (primary ? " primary" : ""),
        label,
      );
      b.type = "button";
      b.onclick = async () => {
        b.disabled = true;
        try {
          await fn();
        } catch (e) {
          if (b.isConnected) this.notice.textContent = e.message;
        } finally {
          b.disabled = false;
        }
      };
      return b;
    }
    async render() {
      const seq = ++this.sequence;
      this.host.replaceChildren();
      this.host.classList.add('cx-mail');
      const toolbar = el("div", "portal-toolbar");
      this.notice = el("p", "portal-note");
      this.notice.setAttribute("role", "status");
      const select = el("select", "portal-search");
      for (const [value, label] of [
        ["all", "All mail"],
        ["received", "Received"],
        ["drafts", "Drafts & approved"],
        ["sent", "Sent"],
        ["scheduled", "Scheduled"],
        ["marketing", "Marketing"],
        ["campaign", "Campaigns"],
        ["enquiry", "Enquiries"],
        ["invoice", "Invoices"],
        ["support", "Support"],
      ]) {
        const o = el("option", "", label);
        o.value = value;
        o.selected = value === this.folder;
        select.append(o);
      }
      select.setAttribute("aria-label", "Email folder");
      select.hidden = true;
      const folders = el('div', 'context-section-tabs'); folders.setAttribute('role', 'tablist'); folders.setAttribute('aria-label', 'Email folders');
      for (const option of select.options) {
        const b = this.button(option.textContent, () => { this.folder = option.value; this.refocusFolder = true; return this.render(); });
        b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(option.value === this.folder)); b.dataset.sectionKey = option.value; folders.append(b);
      }
      folders.onkeydown = e => {
        const tabs=[...folders.children], i=tabs.indexOf(e.target);
        const next={ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
        if(next!==undefined){e.preventDefault();e.stopPropagation();tabs[next].click();}
      };
      if(this.base==='/api/saas/mail') {
        const mast=el('div','cx-premium-mast cx-overview');
        const link=el('a','cx-linkbtn','Unified Inbox');
        link.href='#communications/inbox';
        mast.append(el('h2','',select.selectedOptions[0].textContent),link);
        this.host.append(mast);
      }
      this.host.append(folders);
      // The folder tabs are rebuilt on every change: keep keyboard focus on the selected folder instead of losing it.
      if (this.refocusFolder) {
        this.refocusFolder = false;
        const selected = folders.querySelector('[aria-selected=true]');
        selected?.focus();
        requestAnimationFrame(() => {
          if (seq === this.sequence && document.activeElement === document.body) selected?.focus();
        });
      }
      select.onchange = () => {
        this.folder = select.value;
        this.render();
      };
      const search = el("input", "portal-search");
      search.type = "search";
      search.placeholder = "Search recipient or subject";
      search.value = this.query;
      search.setAttribute("aria-label", "Search emails");
      search.onkeydown = (e) => {
        if (e.key === "Enter") {
          this.query = search.value;
          this.render();
        }
      };
      toolbar.append(
        select,
        search,
        this.button("Search", () => { this.query=search.value.trim(); return this.render(); }),
        this.button("Refresh", () => this.render()),
      );
      if (this.can("create"))
        toolbar.append(this.button("Compose", () => this.compose(), true));
      this.host.append(toolbar, this.notice);
      this.notice.textContent = 'Loading email…';
      this.host.setAttribute('aria-busy','true');
      let d;
      try {
        d = await this.api(this.base + '?' + new URLSearchParams({folder:this.folder,q:this.query}));
      } catch {
        if (seq === this.sequence) {
          this.notice.textContent = 'Email could not be loaded. Check your connection and choose Refresh.';
          this.notice.dataset.tone = 'bad';
        }
        return;
      } finally {
        if (seq === this.sequence) this.host.setAttribute('aria-busy','false');
      }
      if (seq !== this.sequence) return;
      this.ready = d.provider_ready;
      this.notice.textContent =
        (d.provider_ready
          ? "Email provider configured. "
          : "Email provider setup required before sending. ") + d.receipts_note;
      const list = el("div", "portal-mail-list");
      for (const m of d.messages) {
        const b = this.button("", () => this.detail(m));
        b.className = "portal-panel portal-mail-row";
        const text = el("span");
        text.append(
          el("b", "", m.subject),
          el(
            "small",
            "",
            m.recipient +
              " · " +
              m.category +
              " · " +
              new Date(m.created_at).toLocaleString(),
          ),
        );
        b.append(text, el("span", "portal-status", status(m.status)));
        list.append(b);
      }
      for (const m of d.received || []) {
        const b = this.button("", () => {
          const dialog = this.modal(m.subject || "Received email");
          dialog.append(
            el("p", "", m.recipient),
            el("pre", "portal-record-text", m.body),
            el(
              "p",
              "portal-note",
              "Received via the business’s verified email channel.",
            ),
          );
        });
        b.className = "portal-panel portal-mail-row";
        b.append(
          el("b", "", m.subject || "Received email"),
          el("small", "", m.recipient),
          el("span", "portal-status", "Received"),
        );
        list.append(b);
      }
      if (!d.messages.length && !d.received?.length)
        list.append(el("p", "portal-empty", "No emails in this folder."));
      this.host.append(list);
    }
    modal(title) {
      const d = el("dialog", "portal-modal cx-mail-dialog");
      const h = el("div", "portal-toolbar");
      h.append(
        el("h2", "", title),
        this.button("Close", () => d.close()),
      );
      d.setAttribute('aria-label',title);
      d.append(h);
      document.body.append(d);
      this.dialogs.add(d);
      d.addEventListener("close", () => { this.dialogs.delete(d); d.remove(); }, { once: true });
      d.showModal();
      return d;
    }
    compose(m = null) {
      const d = this.modal(m ? "Edit draft" : "Compose email"),
        f = el("form", "portal-form");
      const add = (label, name, type = "input") => {
        const l = el("label", "", label),
          i = el(type);
        i.name = name;
        if (type === "textarea") i.rows = 6;
        i.value = m?.[name] || "";
        l.append(i);
        f.append(l);
        return i;
      };
      const recipient = add("To", "recipient");
      Object.assign(recipient,{type:'email',required:true,maxLength:254});
      Object.assign(add("Subject", "subject"),{required:true,maxLength:240});
      const category = add("Category", "category", "select");
      for (const v of [
        "general",
        "support",
        "enquiry",
        "invoice",
        "marketing",
        "campaign",
      ]) {
        const o = el("option", "", v);
        o.value = v;
        category.append(o);
      }
      category.value = m?.category || "general";
      const body = add("Message", "body", "textarea"),
        schedule = add("Schedule (optional, your local time)", "scheduled_at");
      schedule.type = "datetime-local";
      if (m?.scheduled_at) {
        const date = new Date(m.scheduled_at);
        schedule.value = new Date(date - date.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16);
      }
      Object.assign(body,{required:true,maxLength:30000});
      const brief=el('textarea'), label=el('label','','Facts and purpose · leave out secrets');
      brief.rows=3;
      brief.maxLength=5000;
      label.append(brief);
      const assist=el('details'), promptTitle=el('summary','','Draft with AI');
      const aiNote=el('p','portal-note');
      aiNote.setAttribute('role','status');
      const generate=this.button('Generate draft',async()=>{
        if(brief.value.trim().length<8){aiNote.textContent='Enter at least eight characters.';brief.focus();return;}
        aiNote.textContent='Preparing a draft…';
        try {
          const r=await this.api(this.base+'/ai/draft',{method:'POST',body:JSON.stringify({brief:brief.value,category:category.value})});
          if(!r.draft)throw Error('No draft returned. Write your message below.');
          const preview=el('pre','portal-record-text',r.draft);
          aiNote.replaceChildren(preview,this.button('Use draft in place of message',()=>{
            body.value=r.draft;
            assist.open=false;
            body.focus();
          }));
        } catch(e){aiNote.textContent=e.message;}
      });
      assist.append(promptTitle,label,generate,aiNote);
      f.insertBefore(assist,body.parentElement);
      f.append(el('p','portal-note',this.ready?'Saving creates a draft for approval. It does not send email.':'You can save drafts. Configure Email in Connections before sending.'));
      const error = el("p", "portal-note");
      error.setAttribute("role", "status");
      f.append(error);
      const save = el(
        "button",
        "portal-button primary",
        "Save draft for review",
      );
      f.append(save);
      f.onsubmit = async (e) => {
        e.preventDefault();
        save.disabled = true;
        try {
          const v = Object.fromEntries(new FormData(f));
          v.scheduled_at = v.scheduled_at
            ? new Date(v.scheduled_at).toISOString()
            : null;
          if (m) v.revision = m.revision;
          await this.api(this.base + (m ? "/" + m.id : ""), {
            method: m ? "PUT" : "POST",
            body: JSON.stringify(v),
          });
          if (!d.isConnected) return;
          d.close();
          await this.render();
        } catch (e) {
          error.textContent = e.message;
        } finally {
          save.disabled = false;
        }
      };
      d.append(f);
      recipient.focus();
    }
    async detail(m) {
      const seq = this.sequence;
      const data = await this.api(this.base + "/" + m.id);
      if (seq !== this.sequence || this.host.closest('[hidden]')) return;
      m = data.message;
      const d = this.modal(m.subject);
      d.append(
        el("p", "", m.recipient + " · " + m.category + " · " + status(m.status)),
        el("pre", "portal-record-text", m.body),
      );
      const actions = el("div", "portal-toolbar"),
        error = el("p", "portal-note");
      error.setAttribute("role", "status");
      const action = (label, suffix, permission) => {
        if (this.can(permission))
          actions.append(
            this.button(
              label,
              async () => {
                try {
                  await this.api(this.base + "/" + m.id + "/" + suffix, {
                    method: "POST",
                    body: JSON.stringify({ revision: m.revision }),
                  });
                  if (!d.isConnected) return;
                  d.close();
                  await this.render();
                } catch (e) {
                  if(suffix==='send') {
                    actions.replaceChildren(this.button('Check current status',()=>{ d.close(); return this.render(); }));
                  }
                  error.textContent = e.message;
                }
              },
              suffix === "send",
            ),
          );
      };
      if (
        ["draft", "approved", "scheduled"].includes(m.status) &&
        this.can("edit")
      )
        actions.append(
          this.button("Edit (resets approval)", () => {
            d.close();
            this.compose(m);
          }),
        );
      if (m.status === "draft")
        action("Approve reviewed version", "approve", "approve");
      if(m.scheduled_at)d.append(el('p','portal-note','Scheduled time · '+new Date(m.scheduled_at).toLocaleString()));
      if(['delivery_unknown','reconciliation_required'].includes(m.status))
        d.append(el('p','portal-note','Check provider records before composing a replacement. Delivery is uncertain.'));
      if (m.status === "approved" && this.ready)
        action(
          m.scheduled_at ? "Schedule approved email" : "Send approved email",
          "send",
          "send",
        );
      if (["draft", "approved", "scheduled"].includes(m.status))
        action("Cancel", "cancel", "edit");
      d.append(actions, error, el("h3", "", "Activity"));
      for (const e of data.events)
        d.append(
          el(
            "p",
            "portal-note",
            e.action +
              " · " +
              e.actor +
              " · " +
              new Date(e.created_at).toLocaleString(),
          ),
        );
    }
  }
  window.SuperProMailCentre = MailCentre;
  let business;
  const init = () => {
    if (!document.querySelector("#workspace")) return;
    let view = document.querySelector("#mail-view");
    if (!view) {
      view = el("section", "view");
      view.id = "mail-view";
      view.hidden = true;
      view.append(el("h1", "", "Email folder"));
      document.querySelector(".content-wrap").append(view);
    }
    const host = el("div");
    view.append(host);
    business = new MailCentre(host, {
      api: async (url, opt = {}) => {
        const r = await fetch(url, {
            credentials: "same-origin",
            ...opt,
            headers: {
              "Content-Type": "application/json",
              ...(window.SuperProWorkspaceContext?.headers?.() || {}),
            },
          }),
          d = await r.json();
        if (!r.ok) throw Error(d.error || "Email action failed");
        return d;
      },
      can: (a) => window.SuperProCan?.("mail", a) === true,
    });
  };
  init();
  for (const event of ['superpro:context-invalidated','superpro:access-changed'])
    window.addEventListener(event, () => business?.clear());
  window.addEventListener("gds:viewchange", (e) => {
    if (!business || e.detail.view !== 'mail' || business.pending) return;
    const request = business.render();
    business.pending = request;
    request.finally(() => {
      if (business.pending === request) business.pending = null;
    });
  });
})();
