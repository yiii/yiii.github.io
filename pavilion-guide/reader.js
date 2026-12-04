"use strict";

(() => {
  const el = id => document.getElementById(id);
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const compact = matchMedia("(max-width: 760px)");
  const formats = [
    { id: "pdf", file: "print.bin", mime: "application/pdf" },
    { id: "md", file: "markdown.bin", mime: "text/markdown;charset=utf-8" }
  ];
  let chapters;
  let activeKey;
  let readerBytes;

  async function fetchBytes(file) {
    const response = await fetch("./" + file + "?v=" + encodeURIComponent(document.querySelector(".version").textContent), { credentials: "omit" });
    if (!response.ok) throw new Error("fetch");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 44) throw new Error("format");
    return bytes;
  }

  async function derive(password, salt) {
    const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
      material, { name: "AES-GCM", length: 256 }, false, ["decrypt"]
    );
  }

  function decrypt(key, file, bytes) {
    return crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.subarray(16, 28), additionalData: encoder.encode(file) },
      key, bytes.subarray(28)
    );
  }

  async function prepareDownloads() {
    el("retry").hidden = true;
    el("file-status").textContent = "Готовим файлы для скачивания…";
    const results = await Promise.allSettled(formats.map(async ({ id, file, mime }) => {
      const link = el(id);
      if (link.hasAttribute("href")) return;
      const clear = await decrypt(activeKey, file, await fetchBytes(file));
      link.href = URL.createObjectURL(new Blob([clear], { type: mime }));
      link.removeAttribute("aria-disabled");
    }));
    const failed = results.some(result => result.status === "rejected");
    el("file-status").textContent = failed ? "Не удалось загрузить файл для скачивания." : "";
    el("retry").hidden = !failed;
  }

  function showChapter(moveFocus) {
    const match = /^#p(\d+)$/.exec(location.hash);
    const number = match && Number(match[1]) >= 1 && Number(match[1]) <= chapters.length ? Number(match[1]) : 1;
    const chapter = chapters[number - 1];
    el("folio").textContent = "Раздел " + number + " из " + chapters.length;
    el("chapter-title").textContent = chapter.title;
    el("chapter-body").innerHTML = chapter.html;
    for (const table of el("chapter-body").querySelectorAll("table")) {
      const wrap = document.createElement("div");
      wrap.className = "table-wrap";
      table.replaceWith(wrap);
      wrap.append(table);
    }
    for (const a of el("chapters").querySelectorAll("a")) {
      if (a.hash === "#p" + number) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    el("prev").hidden = number === 1;
    el("next").hidden = number === chapters.length;
    el("prev").href = "#p" + (number - 1);
    el("next").href = "#p" + (number + 1);
    if (compact.matches) el("contents").open = false;
    if (moveFocus) {
      el("chapter-title").focus({ preventScroll: true });
      el("chapter").scrollIntoView({ block: "start" });
    }
  }

  el("reveal").addEventListener("click", () => {
    const input = el("pass");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    el("reveal").textContent = show ? "Скрыть" : "Показать";
    el("reveal").setAttribute("aria-pressed", String(show));
  });

  el("unlock").addEventListener("submit", async event => {
    event.preventDefault();
    const status = el("gate-status");
    el("submit").disabled = true;
    status.classList.remove("error");
    status.textContent = "Открываем памятку…";
    try {
      readerBytes ??= await fetchBytes("reader.bin");
      const key = await derive(el("pass").value, readerBytes.subarray(0, 16));
      const clear = await decrypt(key, "reader.bin", readerBytes);
      chapters = JSON.parse(decoder.decode(clear));
      activeKey = key;
      readerBytes = undefined;
      el("pass").value = "";
      chapters.forEach(({ title }, index) => {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = "#p" + (index + 1);
        a.textContent = title;
        li.append(a);
        el("chapters").append(li);
      });
      el("gate").hidden = true;
      el("reader").hidden = false;
      el("lock").hidden = false;
      showChapter(false);
      el("chapter-title").focus({ preventScroll: true });
      prepareDownloads();
    } catch (error) {
      status.classList.add("error");
      if (error.name === "OperationError") {
        status.textContent = "Неверный пароль. Попробуйте ещё раз.";
        el("pass").focus();
        el("pass").select();
      } else {
        status.textContent = "Не удалось открыть памятку. Проверьте соединение и повторите попытку.";
      }
    } finally {
      el("submit").disabled = false;
    }
  });

  window.addEventListener("hashchange", () => { if (chapters) showChapter(true); });
  el("retry").addEventListener("click", prepareDownloads);
  el("lock").addEventListener("click", () => {
    for (const { id } of formats) {
      if (el(id).hasAttribute("href")) URL.revokeObjectURL(el(id).href);
    }
    history.replaceState(null, "", location.pathname);
    location.reload();
  });
})();
