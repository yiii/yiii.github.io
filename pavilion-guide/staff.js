"use strict";

(() => {
  const byId = id => document.getElementById(id);
  const role = document.body.dataset.role;
  const compact = matchMedia("(max-width: 760px)");
  const labels = {
    en: {
      hosts: "Host guide", mediator: "Mediator guide", technician: "Technician guide", language: "Guide language",
      roles: "Staff guides", names: { hosts: "Host", mediator: "Mediator", technician: "Technician" },
      prompt: "Enter the staff password to open this guide.", password: "Password", show: "Show", hide: "Hide",
      open: "Open guide", lock: "Lock", contents: "In this guide", opening: "Opening…",
      pdf: "Download PDF", preparing: "Preparing PDF…", pdfError: "Couldn’t load the PDF.", retry: "Retry",
      incorrect: "Incorrect password. Try again.", unavailable: "Couldn’t open the guide. Check the connection and try again."
    },
    ru: {
      hosts: "Справочник хоста", mediator: "Справочник медиатора", technician: "Справочник техника", language: "Язык справочника",
      roles: "Справочники по ролям", names: { hosts: "Хост", mediator: "Медиатор", technician: "Техник" },
      prompt: "Введите пароль, чтобы открыть справочник.", password: "Пароль", show: "Показать", hide: "Скрыть",
      open: "Открыть справочник", lock: "Закрыть", contents: "Содержание", opening: "Открываем…",
      pdf: "Скачать PDF", preparing: "Готовим PDF…", pdfError: "Не удалось загрузить PDF.", retry: "Повторить",
      incorrect: "Неверный пароль. Попробуйте ещё раз.", unavailable: "Не удалось открыть справочник. Проверьте соединение и попробуйте ещё раз."
    }
  };

  let language = new URLSearchParams(location.search).get("lang") === "ru" ? "ru" : "en";
  let guide = null;
  let message = "";
  let encrypted = null;
  let activeKey = null;
  const downloads = new Map();
  const text = () => labels[language];

  function renderLabels() {
    const t = text();
    document.documentElement.lang = language;
    document.title = t[role] + " · UBI Pavilion";
    byId("gate-title").textContent = t[role];
    byId("prompt").textContent = t.prompt;
    byId("pass-label").textContent = t.password;
    byId("reveal").textContent = byId("pass").type === "password" ? t.show : t.hide;
    byId("open-label").textContent = t.open;
    byId("lock").textContent = t.lock;
    byId("contents-title").textContent = t.contents;
    byId("languages").setAttribute("aria-label", t.language);
    const roleLinks = byId("roles");
    if (roleLinks) {
      roleLinks.setAttribute("aria-label", t.roles);
      for (const link of roleLinks.children) {
        const destination = link.dataset.guide;
        link.textContent = t.names[destination];
        link.href = "../" + destination + "/" + (language === "ru" ? "?lang=ru" : "");
        if (destination === role) link.setAttribute("aria-current", "page");
      }
    }
    for (const button of byId("languages").children) {
      button.setAttribute("aria-pressed", String(button.dataset.lang === language));
    }
    byId("status").textContent = message ? t[message] : "";
    byId("status").classList.toggle("error", message === "incorrect" || message === "unavailable");
  }

  function renderGuide() {
    const { intro, sections } = guide[language];
    const collapsedImages = new Set([...byId("articles").querySelectorAll(".screen:not([open])")].map(d => d.closest("section").id));
    byId("guide-title").textContent = text()[role];
    byId("lead").textContent = intro;
    byId("links").replaceChildren();
    byId("articles").replaceChildren();
    for (const [id, title, html, imageName, screenLabel, alt, callouts] of sections) {
      const link = document.createElement("a");
      link.href = "#" + id;
      link.textContent = title;
      const item = document.createElement("li");
      item.append(link);
      byId("links").append(item);

      const section = document.createElement("section");
      section.id = id;
      const heading = document.createElement("h2");
      heading.tabIndex = -1;
      heading.textContent = title;
      const body = document.createElement("div");
      // The markup is authored with the guide and authenticated by AES-GCM.
      body.innerHTML = html;
      section.append(heading, body);
      if (imageName) {
        const details = document.createElement("details");
        details.className = "screen";
        details.open = !collapsedImages.has(id);
        const summary = document.createElement("summary");
        summary.textContent = screenLabel;
        const img = document.createElement("img");
        img.src = guide.images[imageName];
        img.alt = alt;
        details.append(summary, img);
        if (callouts) {
          const key = document.createElement("ol");
          key.className = "callouts";
          for (const label of callouts) {
            const item = document.createElement("li");
            item.textContent = label;
            key.append(item);
          }
          details.append(key);
        }
        section.append(details);
      }
      byId("articles").append(section);
    }
    if (guide.pdfs && byId("pdf")) preparePdf();
  }

  function decryptBytes(key, context, bytes) {
    return crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.subarray(16, 28), additionalData: new TextEncoder().encode(context) },
      key, bytes.subarray(28)
    );
  }

  async function loadPdf(lang) {
    const response = await fetch(guide.pdfs[lang].path, { credentials: "omit" });
    if (!response.ok) throw new Error("PDF download failed");
    const bytes = new Uint8Array(await response.arrayBuffer());
    const clear = await decryptBytes(activeKey, "pavilion-guide/" + role + "/pdf/" + lang, bytes);
    return URL.createObjectURL(new Blob([clear], { type: "application/pdf" }));
  }

  async function preparePdf() {
    const lang = language;
    const link = byId("pdf");
    link.removeAttribute("href");
    link.setAttribute("aria-disabled", "true");
    link.download = guide.pdfs[lang].filename;
    byId("pdf-label").textContent = text().pdf;
    byId("pdf-status").textContent = text().preparing;
    byId("pdf-retry").hidden = true;
    byId("pdf-retry").textContent = text().retry;
    if (!downloads.has(lang)) downloads.set(lang, loadPdf(lang));
    const pending = downloads.get(lang);
    try {
      const url = await pending;
      if (language !== lang) return;
      link.href = url;
      link.removeAttribute("aria-disabled");
      byId("pdf-status").textContent = "";
    } catch {
      if (downloads.get(lang) === pending) downloads.delete(lang);
      if (language !== lang) return;
      byId("pdf-status").textContent = text().pdfError;
      byId("pdf-retry").hidden = false;
    }
  }

  byId("pdf-retry")?.addEventListener("click", preparePdf);

  async function readGuide(password) {
    if (!encrypted) {
      const response = await fetch(document.body.dataset.payload, { credentials: "omit" });
      if (!response.ok) throw new Error("Guide download failed");
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length < 44) throw new Error("Incomplete guide");
      encrypted = bytes;
    }
    const encoder = new TextEncoder();
    const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: encrypted.subarray(0, 16), iterations: 600000, hash: "SHA-256" },
      material, { name: "AES-GCM", length: 256 }, false, ["decrypt"]
    );
    const clear = await decryptBytes(key, "pavilion-guide/" + role, encrypted);
    const parsed = JSON.parse(new TextDecoder().decode(clear));
    activeKey = key;
    return parsed;
  }

  byId("languages").addEventListener("click", event => {
    const next = event.target.closest("button")?.dataset.lang;
    if (!next || next === language) return;
    language = next;
    renderLabels();
    if (guide) renderGuide();
  });

  byId("reveal").addEventListener("click", () => {
    const input = byId("pass");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    byId("reveal").setAttribute("aria-pressed", String(show));
    renderLabels();
  });

  byId("unlock").addEventListener("submit", async event => {
    event.preventDefault();
    if (byId("submit").disabled) return;
    byId("submit").disabled = true;
    message = "opening";
    renderLabels();
    try {
      guide = await readGuide(byId("pass").value);
      renderGuide();
      byId("pass").value = "";
      byId("gate").hidden = true;
      byId("reader").hidden = false;
      byId("lock").hidden = false;
      byId("contents").open = !compact.matches;
      message = "";
      const target = byId(location.hash.slice(1));
      const heading = target?.matches("#articles section") ? target.firstElementChild : byId("guide-title");
      heading.focus();
    } catch (error) {
      guide = null;
      message = error.name === "OperationError" ? "incorrect" : "unavailable";
      if (message === "incorrect") {
        byId("pass").focus();
        byId("pass").select();
      }
    } finally {
      byId("submit").disabled = false;
      renderLabels();
    }
  });

  byId("links").addEventListener("click", event => {
    const link = event.target.closest("a");
    if (!link) return;
    if (compact.matches) byId("contents").open = false;
    byId(link.hash.slice(1)).firstElementChild.focus({ preventScroll: true });
  });
  byId("lock").addEventListener("click", () => {
    history.replaceState(null, "", location.pathname);
    location.reload();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted && guide) location.reload();
  });
  renderLabels();
})();
