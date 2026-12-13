/* ============================================================
   RYDA — Writer Panel Script v6.0 (World-Class Editorial Suite)
   Story Quotations, In-Body Photo Inserter, Drag-and-Drop Uploader,
   Inquiries Manager & Multi-Photo Gallery
   ============================================================ */
(function() {
"use strict";

// ─── Phones showing the "desktop" version ─────────────────
// Some phone browsers and in-app browsers open pages in desktop mode
// (about 980px wide). Then none of the phone layout applies, the menu
// covers the story box and everything looks tiny. Detect that case,
// switch on the phone layout and scale the page back to phone size.
(function fitPhoneInDesktopMode() {
  try {
    const root = document.documentElement;
    const sw = Math.round(window.screen && window.screen.width || 0);
    const coarse = window.matchMedia && window.matchMedia("(hover: none) and (pointer: coarse)").matches;
    if (!coarse || !sw || sw > 900) return;
    root.classList.add("wr-phone");
    const vw = window.innerWidth || root.clientWidth || 0;
    if (vw < sw * 1.3) return; // normal phone view, nothing to do

    const forceMedia = (rules) => {
      for (const rule of Array.from(rules || [])) {
        if (rule.cssRules && !(rule.media)) { forceMedia(rule.cssRules); continue; }
        if (!rule.media) continue;
        const text = rule.media.mediaText || "";
        const max = text.match(/max-width:\s*(\d+(?:\.\d+)?)px/);
        const min = text.match(/min-width:\s*(\d+(?:\.\d+)?)px/);
        if (/print/.test(text) && !/screen|all/.test(text)) continue;
        if (max && !min && sw <= parseFloat(max[1]) && !/(^|,)\s*all\s*$/.test(text)) {
          try { rule.media.appendMedium("all"); } catch {}
        } else if (min && !max && sw < parseFloat(min[1])) {
          try { rule.media.mediaText = "not all"; } catch {}
        }
        if (rule.cssRules) forceMedia(rule.cssRules);
      }
    };
    for (const sheet of Array.from(document.styleSheets)) {
      try { forceMedia(sheet.cssRules); } catch { /* other-origin sheet */ }
    }

    const z = vw / sw;
    root.style.zoom = String(z);
    root.classList.add("wr-zoomed");
    root.style.setProperty("--wr-vh", Math.round((window.innerHeight || 700) / z) + "px");
  } catch { /* never block the Writer */ }
})();

const TOKEN_KEY = "ryda_writer_token";
const DRAFT_KEY = "ryda_writer_draft";
const EDIT_DRAFT_KEY = "ryda_writer_edit_draft"; // unsaved changes to an existing post, kept apart from the new-post draft
const VALID_TOKEN = "RYDA5555";

// ─── State ────────────────────────────────────────────────
let writerToken = (() => {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
})();
let allPosts = [];
let allInquiries = [];
let postViewMap = {};
let currentPanel = "new-post";
let isEditorPreview = false;
let uploadedImages = []; // [{ url: string, caption: string, credit: string, width?: number, height?: number, type?: string }]
let editingPostId = null;
let savedRange = null;
let editBaseline = "";          // snapshot of a post when it was opened for editing
let pendingDraftIsEdit = false; // the draft banner is offering unsaved post edits
let editingFigureEl = null; // If editing an existing inline <figure> in the modal
let pendingEditId = (() => {
  try {
    return new URLSearchParams(window.location.search).get("edit") || null;
  } catch {
    return null;
  }
})();
let slugManuallyEdited = false;

// ─── Helper ───────────────────────────────────────────────
function normalizeImageObj(item) {
  if (!item) return null;
  if (typeof item === "string") return { url: item, caption: "", credit: "" };
  return {
    url: item.url || "",
    caption: item.caption || "",
    credit: item.credit || "",
    ...(Number(item.width) ? { width: Number(item.width) } : {}),
    ...(Number(item.height) ? { height: Number(item.height) } : {}),
    ...(item.type ? { type: item.type } : {}),
  };
}

function slugifyClient(str, stripTrailingHash = false) {
  let s = String(str || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]s\b/gi, "s")
    .replace(/['’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  if (stripTrailingHash) {
    s = s.replace(/-(?=[a-z0-9]*\d)[a-z0-9]{6,9}$/, "");
  }
  return s;
}

function normalizeTagsClient(raw) {
  const list = Array.isArray(raw) ? raw : (typeof raw === "string" ? [raw] : []);
  const out = [];
  const seen = new Set();
  for (const entry of list) {
    if (!entry || typeof entry !== "string") continue;
    for (const part of entry.split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const chunks = trimmed.includes("#")
        ? trimmed.split(/(?=#)|\s+#/).map(s => s.replace(/^#+/, "").trim()).filter(Boolean)
        : [trimmed];
      for (let t of chunks) {
        t = t.replace(/^#+/, "").replace(/\s+/g, " ").trim();
        if (!t) continue;
        if (!t.includes(" ") && /[a-z][A-Z]/.test(t)) {
          t = t.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").trim();
        }
        const k = t.toLowerCase();
        if (!seen.has(k)) { seen.add(k); out.push(t); }
      }
    }
  }
  return out;
}

function esc(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ─── DOM refs ─────────────────────────────────────────────
const loginScreen       = document.getElementById("login-screen");
const dashboard         = document.getElementById("dashboard");
const loginForm         = document.getElementById("login-form");
const tokenInput        = document.getElementById("token-input");
const loginBtn          = document.getElementById("login-btn");
const loginBtnText      = document.getElementById("login-btn-text");
const loginSpinner      = document.getElementById("login-spinner");
const loginError        = document.getElementById("login-error");
const logoutBtn         = document.getElementById("logout-btn");

const panels            = document.querySelectorAll(".panel");
const sbLinks           = document.querySelectorAll(".sb-link[data-panel]");
const postForm          = document.getElementById("post-form");
const publishBtn        = document.getElementById("publish-btn");
const publishBtnText    = document.getElementById("publish-btn-text");
const publishSpinner    = document.getElementById("publish-spinner");
const formFeedback      = document.getElementById("form-feedback");
const draftClear        = document.getElementById("draft-clear");
const richEditor        = document.getElementById("f-content");
const contentHidden     = document.getElementById("f-content-hidden");
const previewBtn        = document.getElementById("preview-btn");
const previewClose      = document.getElementById("preview-close");
const postPreview       = document.getElementById("post-preview");
const postsList         = document.getElementById("posts-list");
const postsSearch       = document.getElementById("posts-search");
const refreshPostsBtn   = document.getElementById("refresh-posts");

const editingBanner       = document.getElementById("editing-banner");
const editingBannerTitle  = document.getElementById("editing-banner-title");
const btnBackToAllPosts   = document.getElementById("btn-back-to-all-posts");
const topBackPostsBtn     = document.getElementById("top-back-posts-btn");
const btnCancelEdit       = document.getElementById("btn-cancel-edit");
const editorPanelHeading  = document.getElementById("editor-panel-heading");
const editorPanelSub      = document.getElementById("editor-panel-sub");

const inquiriesList     = document.getElementById("inquiries-list");
const inquiriesSearch   = document.getElementById("inquiries-search");
const refreshInquiriesBtn = document.getElementById("refresh-inquiries");
const inquiriesCountBadge = document.getElementById("inquiries-count");

const dropzone          = document.getElementById("upload-dropzone");
const imgFileInput      = document.getElementById("f-image-file");
const imgUrlInput       = document.getElementById("f-image-url-input");
const addUrlBtn         = document.getElementById("add-url-btn");
const featuredImgHidden = document.getElementById("f-image");
const uploadStatus      = document.getElementById("upload-status");

const galleryGrid       = document.getElementById("gallery-grid");
const galleryCount      = document.getElementById("gallery-count");

const sidebarEl         = document.querySelector(".sidebar");
const mobileSidebarBtn  = document.getElementById("mobile-sidebar-btn");
const sidebarBackdrop   = document.getElementById("sidebar-backdrop");

// Inline Photo Modal refs
const ipmModal          = document.getElementById("inline-photo-modal");
const ipmTitle          = document.getElementById("ipm-title");
const ipmClose          = document.getElementById("ipm-close");
const ipmCancel         = document.getElementById("ipm-cancel");
const ipmTabs           = document.querySelectorAll("[data-ipm-tab]");
const ipmPaneUpload     = document.getElementById("ipm-pane-upload");
const ipmPaneGallery    = document.getElementById("ipm-pane-gallery");
const ipmPaneUrl        = document.getElementById("ipm-pane-url");
const ipmDropzone       = document.getElementById("ipm-dropzone");
const ipmFileInput      = document.getElementById("ipm-file-input");
const ipmUploadStatus   = document.getElementById("ipm-upload-status");
const ipmGalGrid        = document.getElementById("ipm-gallery-grid");
const ipmGalCount       = document.getElementById("ipm-gal-count");
const ipmUrlInput       = document.getElementById("ipm-url-input");
const ipmUrlLoad        = document.getElementById("ipm-url-load");
const ipmPreviewBox     = document.getElementById("ipm-preview-box");
const ipmPreviewImg     = document.getElementById("ipm-preview-img");
const ipmCaption        = document.getElementById("ipm-caption");
const ipmCredit         = document.getElementById("ipm-credit");
const ipmLayout         = document.getElementById("ipm-layout");
const ipmPositionWrap   = document.getElementById("ipm-position-wrap");
const ipmPosition       = document.getElementById("ipm-position");
const ipmInsertBtn      = document.getElementById("ipm-insert-btn");
const autoPlacePhotosBtn = document.getElementById("auto-place-photos-btn");
let ipmSelectedUrl      = "";

const editorWordCount   = document.getElementById("editor-word-count");
const editorSaveStatus  = document.getElementById("editor-save-status");
const postsCatFilter    = document.getElementById("posts-cat-filter");
const postsSummaryBar   = document.getElementById("posts-summary-bar");
const newPostQuickBtn   = document.getElementById("new-post-quick-btn");
const adminHealthStatus = document.getElementById("admin-health-status");
const refreshHealthBtn  = document.getElementById("refresh-health-btn");
const exportPostsBtn    = document.getElementById("export-posts-btn");
const exportInqBtn      = document.getElementById("export-inquiries-btn");
const quickAddPhotoBtn  = document.getElementById("quick-add-photo-btn");
const cleanupStorageBtn = document.getElementById("cleanup-storage-btn");
const repairBrokenBtn   = document.getElementById("repair-broken-btn");
const optimizeExistingBtn = document.getElementById("optimize-existing-btn");
const migrateBlobBtn    = document.getElementById("migrate-blob-btn");
const seoMigrateBtn     = document.getElementById("seo-migrate-btn");
const adminStorageFb    = document.getElementById("admin-storage-feedback");
const adminBrokenPosts  = document.getElementById("admin-broken-posts");
const cloudDraftBanner  = document.getElementById("cloud-draft-banner");
const cloudDraftDesc    = document.getElementById("cloud-draft-desc");
const loadCloudDraftBtn = document.getElementById("load-cloud-draft-btn");
const dismissCloudBtn   = document.getElementById("dismiss-cloud-draft-btn");
const syncCloudNowBtn   = document.getElementById("sync-cloud-now-btn");
const slugInput         = document.getElementById("f-slug");
const seoAutoSlugBtn    = document.getElementById("seo-auto-slug-btn");
const seoTitleInput     = document.getElementById("f-seo-title");
const seoDescInput      = document.getElementById("f-seo-description");
const focusKwInput      = document.getElementById("f-focus-keyword");
const seoPreviewUrl     = document.getElementById("seo-preview-url");
const seoPreviewTitle   = document.getElementById("seo-preview-title");
const seoPreviewDesc    = document.getElementById("seo-preview-desc");
const seoScorePill      = document.getElementById("seo-score-pill");
const seoChecklist      = document.getElementById("seo-checklist");
const seoDescCount      = document.getElementById("seo-desc-count");
let cloudDraftTimer     = null;
let pendingCloudDraft   = null;

// ─── Auth ─────────────────────────────────────────────────
function showDashboard() {
  if (loginScreen) {
    loginScreen.hidden = true;
    loginScreen.style.setProperty("display", "none", "important");
  }
  if (dashboard) {
    dashboard.hidden = false;
    dashboard.style.setProperty("display", "grid", "important");
  }
  switchPanel("new-post");
  if (pendingEditId) {
    const idToLoad = pendingEditId;
    pendingEditId = null;
    loadPostForEdit(idToLoad);
  } else {
    restoreDraft();
    checkCloudDraft();
  }
  updateSeoPreviewAndScore();
  fetchInquiriesCount();
}

function showLogin() {
  if (loginScreen) {
    loginScreen.hidden = false;
    loginScreen.style.setProperty("display", "flex", "important");
  }
  if (dashboard) {
    dashboard.hidden = true;
    dashboard.style.setProperty("display", "none", "important");
  }
  writerToken = "";
  try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
  try { localStorage.removeItem(TOKEN_KEY); } catch {}
}

async function verifyToken(token) {
  if (!token) return false;
  try {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: token.trim() })
    });
    const data = await res.json();
    return res.ok && data.success && data.valid;
  } catch (err) {
    const clean = token.trim();
    return clean === "RYDA5555" || clean === "12345678" || clean === "RYDA2026" || clean === "rydarohingya";
  }
}

if (loginForm) {
  const togglePwBtn = document.getElementById("toggle-pw-btn");
  if (togglePwBtn && tokenInput) {
    togglePwBtn.addEventListener("click", () => {
      if (tokenInput.type === "password") {
        tokenInput.type = "text";
        togglePwBtn.textContent = "🙈";
      } else {
        tokenInput.type = "password";
        togglePwBtn.textContent = "👁️";
      }
    });
  }

  loginForm.addEventListener("submit", async e => {
    e.preventDefault();
    const token = tokenInput.value.trim();
    if (!token) return;

    loginBtn.disabled = true;
    loginBtnText.hidden = true;
    loginSpinner.hidden = false;
    loginError.hidden = true;

    const ok = await verifyToken(token);

    loginBtn.disabled = false;
    loginBtnText.hidden = false;
    loginSpinner.hidden = true;

    if (ok) {
      writerToken = token;
      try { sessionStorage.setItem(TOKEN_KEY, token); } catch {}
      try { localStorage.setItem(TOKEN_KEY, token); } catch {}
      showDashboard();
    } else {
      loginError.hidden = false;
      tokenInput.select();
    }
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", () => {
    if (confirm("Log out from the RYDA Writer Panel?")) showLogin();
  });
}

if (writerToken) {
  verifyToken(writerToken).then(ok => {
    if (ok) {
      showDashboard();
    } else {
      showLogin();
    }
  });
}

// ─── Panel switching ──────────────────────────────────────
function switchPanel(name) {
  currentPanel = name;
  try { document.body.dataset.wrPanel = name; } catch {}
  panels.forEach(p => {
    p.classList.toggle("is-active", p.id === `panel-${name}`);
    p.hidden = p.id !== `panel-${name}`;
  });
  sbLinks.forEach(l => l.classList.toggle("is-active", l.dataset.panel === name));
  if (name === "all-posts") fetchPosts();
  if (name === "inquiries") fetchInquiries();
  if (name === "analytics") fetchAnalytics();
  if (name === "admin-tools") refreshAdminHealth();
}

sbLinks.forEach(l => {
  l.addEventListener("click", () => {
    if (l.dataset.panel === "new-post" && editingPostId) startNewPost();
    switchPanel(l.dataset.panel);
    if (sidebarEl) sidebarEl.classList.remove("is-open");
    if (sidebarBackdrop) sidebarBackdrop.hidden = true;
  });
});

if (mobileSidebarBtn && sidebarEl) {
  mobileSidebarBtn.addEventListener("click", () => {
    const open = sidebarEl.classList.toggle("is-open");
    if (sidebarBackdrop) sidebarBackdrop.hidden = !open;
  });
}
if (sidebarBackdrop && sidebarEl) {
  sidebarBackdrop.addEventListener("click", () => {
    sidebarEl.classList.remove("is-open");
    sidebarBackdrop.hidden = true;
  });
}

// ─── Selection & Clean HTML Helpers ───────────────────────
function saveEditorSelection() {
  if (!richEditor) return;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  if (!richEditor.contains(range.commonAncestorContainer)) return;
  const ancEl = range.commonAncestorContainer.nodeType === 1
    ? range.commonAncestorContainer
    : range.commonAncestorContainer.parentElement;
  if (ancEl && ancEl.closest && ancEl.closest(".inline-fig-controls, figure[contenteditable='false']")) return;
  savedRange = range.cloneRange();
}

function getCleanEditorHTML() {
  if (!richEditor) return "";
  const clone = richEditor.cloneNode(true);
  clone.querySelectorAll(".inline-fig-controls").forEach(el => el.remove());
  clone.querySelectorAll("figure[data-uploading]").forEach(el => el.remove());
  clone.querySelectorAll("figure[contenteditable]").forEach(el => el.removeAttribute("contenteditable"));
  return clone.innerHTML;
}

function createEmptyParagraph() {
  const p = document.createElement("p");
  p.appendChild(document.createElement("br"));
  return p;
}

function placeCaretAtStart(el) {
  if (!el) return;
  richEditor.focus();
  const sel = window.getSelection();
  const range = document.createRange();
  range.setStart(el, 0);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
  savedRange = range.cloneRange();
}

function getTopLevelEditorBlock(node) {
  let cur = node && node.nodeType === 1 ? node : node?.parentElement;
  while (cur && cur !== richEditor && cur.parentElement !== richEditor) {
    cur = cur.parentElement;
  }
  return cur && cur !== richEditor ? cur : null;
}

function hasMeaningfulContent(node) {
  if (!node) return false;
  if (node.querySelector && node.querySelector("img, figure, blockquote, hr")) return true;
  return (node.textContent || "").replace(/\u00a0/g, " ").trim().length > 0;
}

// ─── Toolbar / Rich Editor Commands (Mobile + Desktop safe) ───
const toolBtns = document.querySelectorAll(".tool-btn");

toolBtns.forEach(btn => {
  btn.addEventListener("pointerdown", e => {
    saveEditorSelection();
    if (e.pointerType !== "touch") {
      e.preventDefault();
    }
  });
  btn.addEventListener("click", e => {
    e.preventDefault();
    execFormat(btn.dataset.cmd);
  });
});

if (quickAddPhotoBtn) {
  quickAddPhotoBtn.addEventListener("pointerdown", () => saveEditorSelection());
  quickAddPhotoBtn.addEventListener("click", () => openPhotoSheet());
}

function normalizeLooseEditorNodes(preserveRange = null) {
  if (!richEditor) return preserveRange;
  // Convert any bare text / inline nodes directly under #f-content into <p> blocks
  const children = Array.from(richEditor.childNodes);
  let hasLoose = children.some(n =>
    (n.nodeType === 3 && n.textContent.trim().length > 0) ||
    (n.nodeType === 1 && /^(BR|SPAN|B|STRONG|I|EM|U|A)$/i.test(n.tagName))
  );
  if (!hasLoose) return preserveRange;

  let caretInfo = null;
  if (preserveRange && richEditor.contains(preserveRange.startContainer)) {
    caretInfo = { node: preserveRange.startContainer, offset: preserveRange.startOffset };
  }

  let currentP = null;
  children.forEach(node => {
    const isBlock = node.nodeType === 1 && /^(P|DIV|H1|H2|H3|H4|UL|OL|BLOCKQUOTE|FIGURE|HR)$/i.test(node.tagName);
    if (isBlock) {
      currentP = null;
      return;
    }
    if (node.nodeType === 1 && node.tagName === "BR") {
      // A <br> between inline runs starts a new paragraph
      if (currentP) {
        currentP = null;
      }
      richEditor.removeChild(node);
      return;
    }
    if (node.nodeType === 3 && !node.textContent.replace(/\u00a0/g, " ").trim()) {
      if (!currentP) {
        richEditor.removeChild(node);
        return;
      }
    }
    if (!currentP) {
      currentP = document.createElement("p");
      richEditor.insertBefore(currentP, node);
    }
    currentP.appendChild(node);
  });

  if (caretInfo && richEditor.contains(caretInfo.node)) {
    try {
      const r = document.createRange();
      r.setStart(caretInfo.node, caretInfo.offset);
      r.collapse(true);
      const sel = window.getSelection();
      if (sel) { sel.removeAllRanges(); sel.addRange(r); }
      savedRange = r.cloneRange();
      return r;
    } catch {}
  }
  return preserveRange;
}

function insertHTMLAtCursor(html, splitCurrentBlock = false) {
  if (!richEditor) return;

  // Build fragment from html
  const temp = document.createElement("div");
  temp.innerHTML = html.trim();
  const nodesToInsert = Array.from(temp.childNodes);
  if (!nodesToInsert.length) return;

  // Restore saved range if current selection isn't inside richEditor
  const sel = window.getSelection();
  let range = null;
  if (sel && sel.rangeCount > 0 && richEditor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
    range = sel.getRangeAt(0);
  } else if (savedRange && richEditor.contains(savedRange.commonAncestorContainer)) {
    range = savedRange.cloneRange();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }

  if (splitCurrentBlock && range) {
    range = normalizeLooseEditorNodes(range) || range;
  }

  // If splitting a paragraph/div block (e.g. inserting a photo or quote mid-paragraph)
  if (splitCurrentBlock && range) {
    const topBlock = getTopLevelEditorBlock(range.startContainer);
    if (topBlock && /^(P|DIV|H2|H3|H4)$/i.test(topBlock.tagName) && !topBlock.closest("blockquote, .testimony-card, figure")) {
      range.deleteContents();

      // Extract AFTER-cursor content FIRST so startContainer/startOffset on the left stay valid!
      const afterRange = document.createRange();
      afterRange.setStart(range.startContainer, range.startOffset);
      afterRange.setEnd(topBlock, topBlock.childNodes.length);
      const afterFrag = afterRange.extractContents();

      // Now extract BEFORE-cursor content safely
      const beforeRange = document.createRange();
      beforeRange.setStart(topBlock, 0);
      const safeEndNode = richEditor.contains(range.startContainer) ? range.startContainer : topBlock;
      const safeEndOffset = safeEndNode === topBlock
        ? topBlock.childNodes.length
        : Math.min(range.startOffset, safeEndNode.nodeType === 3 ? safeEndNode.length : safeEndNode.childNodes.length);
      beforeRange.setEnd(safeEndNode, safeEndOffset);
      const beforeFrag = beforeRange.extractContents();

      const beforeEl = document.createElement(topBlock.tagName === "DIV" ? "p" : topBlock.tagName.toLowerCase());
      beforeEl.appendChild(beforeFrag);

      const afterEl = document.createElement("p");
      afterEl.appendChild(afterFrag);

      const afterHasContent = hasMeaningfulContent(afterEl);
      const filteredNodes = afterHasContent
        ? nodesToInsert.filter((n, i) => !(i === nodesToInsert.length - 1 && n.tagName === "P" && !hasMeaningfulContent(n)))
        : nodesToInsert;

      const parent = topBlock.parentNode;
      if (hasMeaningfulContent(beforeEl)) {
        parent.insertBefore(beforeEl, topBlock);
      }

      let lastInserted = null;
      filteredNodes.forEach(n => {
        lastInserted = parent.insertBefore(n, topBlock);
      });

      let focusTarget = null;
      if (afterHasContent) {
        focusTarget = parent.insertBefore(afterEl, topBlock);
      } else {
        if (lastInserted && lastInserted.tagName === "P" && !hasMeaningfulContent(lastInserted)) {
          focusTarget = lastInserted;
        } else {
          focusTarget = parent.insertBefore(createEmptyParagraph(), topBlock);
        }
      }

      parent.removeChild(topBlock);
      decorateInlineFigures();
      placeCaretAtStart(focusTarget);
      syncHidden();
      saveDraft();
      return;
    }
  }

  // Standard insertion at range or end of editor
  richEditor.focus();
  if (range) {
    range.deleteContents();
    const frag = document.createDocumentFragment();
    let lastNode = null;
    nodesToInsert.forEach(n => {
      lastNode = frag.appendChild(n);
    });
    range.insertNode(frag);
    if (lastNode) {
      if (lastNode.tagName === "P") {
        placeCaretAtStart(lastNode);
      } else {
        range.setStartAfter(lastNode);
        range.collapse(true);
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
        }
        savedRange = range.cloneRange();
      }
    }
  } else {
    let lastNode = null;
    nodesToInsert.forEach(n => {
      lastNode = richEditor.appendChild(n);
    });
    if (splitCurrentBlock && (!lastNode || lastNode.tagName !== "P")) {
      lastNode = richEditor.appendChild(createEmptyParagraph());
    }
    if (lastNode) placeCaretAtStart(lastNode);
  }

  decorateInlineFigures();
  syncHidden();
  saveDraft();
}

function buildInlineFigureHTML(url, caption = "", credit = "", layout = "center") {
  const alignClass = ["center", "wide", "left", "right"].includes(layout) ? `align-${layout}` : "align-center";
  const capText = (caption || "").trim();
  const credText = (credit || "").trim();
  const figcaptionHTML = (capText || credText)
    ? `<figcaption>${esc(capText)}${capText && credText ? ' ' : ''}${credText ? `<span class="photo-credit">${esc(credText)}</span>` : ''}</figcaption>`
    : "";
  return `<figure class="article-inline-image ${alignClass}" contenteditable="false"><img src="${esc(url)}" alt="${esc(capText || "Article photo")}" />${figcaptionHTML}</figure><p><br></p>`;
}

function decorateInlineFigures() {
  if (!richEditor) return;
  decorateExtraBlocks();
  richEditor.querySelectorAll("figure.article-inline-image").forEach(fig => {
    fig.setAttribute("contenteditable", "false");
    const imgEl = fig.querySelector("img");
    if (imgEl && imgEl.hasAttribute("loading")) {
      imgEl.removeAttribute("loading");
    }
    if (fig.querySelector(".inline-fig-controls:not(.wx-figmeta)")) return;

    const bar = document.createElement("div");
    bar.className = "inline-fig-controls";
    bar.setAttribute("contenteditable", "false");
    bar.innerHTML = `
      <button type="button" class="ifc-btn ifc-edit" title="Edit caption, credit or alignment">✏️ Edit Caption &amp; Size</button>
      <button type="button" class="ifc-btn ifc-up" title="Move photo up">↑</button>
      <button type="button" class="ifc-btn ifc-down" title="Move photo down">↓</button>
      <button type="button" class="ifc-btn ifc-para" title="Add paragraph below">↵ Text Below</button>
      <button type="button" class="ifc-btn ifc-del" title="Remove photo from body">✕</button>
    `;

    bar.querySelector(".ifc-edit").addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      openInlinePhotoModal({ figureEl: fig });
    });

    bar.querySelector(".ifc-up").addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      const prev = fig.previousElementSibling;
      if (prev && fig.parentNode) {
        fig.parentNode.insertBefore(fig, prev);
        syncHidden();
        saveDraft();
      }
    });

    bar.querySelector(".ifc-down").addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      const next = fig.nextElementSibling;
      if (next && fig.parentNode) {
        fig.parentNode.insertBefore(next, fig);
        syncHidden();
        saveDraft();
      }
    });

    bar.querySelector(".ifc-para").addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      const p = createEmptyParagraph();
      if (fig.nextSibling) fig.parentNode.insertBefore(p, fig.nextSibling);
      else fig.parentNode.appendChild(p);
      placeCaretAtStart(p);
      syncHidden();
      saveDraft();
    });

    bar.querySelector(".ifc-del").addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      fig.remove();
      syncHidden();
      saveDraft();
    });

    fig.insertBefore(bar, fig.firstChild);
  });
}

let wrRestoreRange = null;
function execFormat(cmd) {
  if (!richEditor) return;
  richEditor.focus();
  // Coming from the Add-a-block menu: put the cursor back exactly where it was
  if (wrRestoreRange) {
    try {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(wrRestoreRange.cloneRange());
      savedRange = wrRestoreRange.cloneRange();
    } catch {}
    wrRestoreRange = null;
  }

  switch (cmd) {
    case "undo":
      document.execCommand("undo");
      break;
    case "redo":
      document.execCommand("redo");
      break;
    case "bold":
      document.execCommand("bold");
      break;
    case "italic":
      document.execCommand("italic");
      break;
    case "underline":
      document.execCommand("underline");
      break;
    case "link": {
      const sel = window.getSelection();
      const hasSel = sel && sel.rangeCount > 0 && richEditor.contains(sel.anchorNode) && sel.toString().trim().length > 0;
      const url = prompt("Enter URL (https://...):", "https://");
      if (url && (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("/"))) {
        if (hasSel) {
          document.execCommand("createLink", false, url);
        } else {
          const text = prompt("Enter link text:", url) || url;
          insertHTMLAtCursor(`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a> `, false);
        }
      }
      break;
    }
    case "hr":
      insertHTMLAtCursor(`<hr /><p><br></p>`, true);
      break;
    case "h2":
      wrapBlock("H2");
      break;
    case "h3":
      wrapBlock("H3");
      break;
    case "ul":
      document.execCommand("insertUnorderedList");
      break;
    case "ol":
      document.execCommand("insertOrderedList");
      break;
    case "storyQuote": {
      const sel = window.getSelection();
      const selText = (sel && richEditor.contains(sel.anchorNode)) ? sel.toString().trim() : "";
      const quoteText = selText || "Write survivor or eyewitness quotation here...";
      insertHTMLAtCursor(`
        <blockquote class="story-quote">
          <p>"${selText ? esc(quoteText) : `<span data-wr-fill>${esc(quoteText)}</span>`}"</p>
          <cite>— Speaker Name, Context / Camp Location</cite>
        </blockquote>
        <p><br></p>
      `, true);
      break;
    }
    case "pullquote": {
      const sel = window.getSelection();
      const selText = (sel && richEditor.contains(sel.anchorNode)) ? sel.toString().trim() : "";
      const quoteText = selText || "Key editorial quotation or impactful statement highlight...";
      insertHTMLAtCursor(`
        <blockquote class="pull-quote">
          "${selText ? esc(quoteText) : `<span data-wr-fill>${esc(quoteText)}</span>`}"
        </blockquote>
        <p><br></p>
      `, true);
      break;
    }
    case "testimony": {
      const sel = window.getSelection();
      const selText = (sel && richEditor.contains(sel.anchorNode)) ? sel.toString().trim() : "";
      const quoteText = selText || "Firsthand field report or testimony quote details here...";
      insertHTMLAtCursor(`
        <div class="testimony-card">
          <div class="testimony-badge">Eyewitness Dispatch</div>
          <p class="testimony-text">"${selText ? esc(quoteText) : `<span data-wr-fill>${esc(quoteText)}</span>`}"</p>
          <div class="testimony-author">
            <strong>Witness / Staff Name</strong> — <span>Role or Camp Location</span>
          </div>
        </div>
        <p><br></p>
      `, true);
      break;
    }
    case "insertInlinePhoto":
      openPhotoSheet();
      break;
    case "photoQuote":
      openPhotoSheet("quote");
      break;
    case "gallery":
      openGalleryPicker();
      break;
    case "clear":
      document.execCommand("removeFormat");
      break;
  }
  selectFillText();
  syncHidden();
  updateToolbarState();
}

// After adding a quote, select its sample words so typing replaces them
function selectFillText() {
  if (!richEditor) return;
  const fills = richEditor.querySelectorAll("[data-wr-fill]");
  if (!fills.length) return;
  let target = null;
  fills.forEach(span => {
    const t = document.createTextNode(span.textContent || "");
    span.replaceWith(t);
    target = t;
  });
  if (!target) return;
  try {
    richEditor.focus({ preventScroll: true });
    const r = document.createRange();
    r.selectNodeContents(target);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    savedRange = r.cloneRange();
    const block = target.parentElement && target.parentElement.closest("blockquote, .testimony-card");
    if (block) block.scrollIntoView({ block: "center", behavior: "smooth" });
  } catch {}
}

function insertInlinePhotoIntoBody(url, caption = "", credit = "", layout = "center") {
  if (!url) return;
  const figHtml = buildInlineFigureHTML(url, caption, credit, layout);
  insertHTMLAtCursor(figHtml, true);
  showUploadStatus("✓ Photo inserted cleanly into story body", "success");
}

// ─── Inline Photo Modal Logic ─────────────────────────────
function switchIpmTab(tabName) {
  ipmTabs.forEach(t => t.classList.toggle("is-active", t.dataset.ipmTab === tabName));
  if (ipmPaneUpload) { ipmPaneUpload.hidden = tabName !== "upload"; ipmPaneUpload.classList.toggle("is-active", tabName === "upload"); }
  if (ipmPaneGallery) { ipmPaneGallery.hidden = tabName !== "gallery"; ipmPaneGallery.classList.toggle("is-active", tabName === "gallery"); }
  if (ipmPaneUrl) { ipmPaneUrl.hidden = tabName !== "url"; ipmPaneUrl.classList.toggle("is-active", tabName === "url"); }
}

function setIpmSelectedPhoto(url, caption = "", credit = "") {
  ipmSelectedUrl = url || "";
  if (ipmPreviewImg && ipmPreviewBox) {
    if (ipmSelectedUrl) {
      ipmPreviewImg.src = ipmSelectedUrl;
      ipmPreviewBox.hidden = false;
    } else {
      ipmPreviewImg.src = "";
      ipmPreviewBox.hidden = true;
    }
  }
  if (caption && ipmCaption && !ipmCaption.value) ipmCaption.value = caption;
  if (credit && ipmCredit && !ipmCredit.value) ipmCredit.value = credit;
  if (ipmInsertBtn) ipmInsertBtn.disabled = !ipmSelectedUrl;
  renderIpmGallery();
}

function renderIpmGallery() {
  if (!ipmGalGrid) return;
  if (ipmGalCount) ipmGalCount.textContent = String(uploadedImages.length);
  if (!uploadedImages.length) {
    ipmGalGrid.innerHTML = '<div class="ipm-gallery-empty">No photos uploaded to this post yet. Use "Upload New Photo" or "Image URL".</div>';
    return;
  }
  ipmGalGrid.innerHTML = uploadedImages.map((imgObj, i) => `
    <button type="button" class="ipm-gal-item${imgObj.url === ipmSelectedUrl ? " is-selected" : ""}" data-ipm-gal-idx="${i}">
      <img src="${esc(imgObj.url)}" alt="${esc(imgObj.caption || `Photo ${i + 1}`)}">
      ${i === 0 ? '<span class="ipm-gal-badge">Cover</span>' : ''}
    </button>
  `).join("");

  ipmGalGrid.querySelectorAll("[data-ipm-gal-idx]").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = parseInt(btn.dataset.ipmGalIdx, 10);
      const item = uploadedImages[idx];
      if (!item) return;
      if (ipmCaption) ipmCaption.value = item.caption || "";
      if (ipmCredit) ipmCredit.value = item.credit || "";
      setIpmSelectedPhoto(item.url);
    });
  });
}

function getEditorParagraphBlocks() {
  if (!richEditor) return [];
  normalizeLooseEditorNodes();
  return Array.from(richEditor.children).filter(el => {
    if (el.matches("figure, .inline-fig-controls")) return false;
    const txt = (el.textContent || "").replace(/\u00a0/g, " ").trim();
    return txt.length > 0;
  });
}

function populateIpmPositions(preferCursor = false) {
  if (!ipmPosition) return;
  const blocks = getEditorParagraphBlocks();
  const hasValidCursor = !!(savedRange && richEditor && richEditor.contains(savedRange.commonAncestorContainer));
  const opts = [];

  if (hasValidCursor) {
    opts.push(`<option value="cursor">📍 At My Cursor Position (where I clicked in text)</option>`);
  }
  if (blocks.length >= 2) {
    const midIdx = Math.floor(blocks.length / 2) - 1;
    opts.push(`<option value="after:${midIdx}">✨ Middle of Article (After Paragraph ${midIdx + 1} of ${blocks.length})</option>`);
  }
  blocks.forEach((b, i) => {
    const preview = (b.textContent || "").replace(/\s+/g, " ").trim().slice(0, 56);
    opts.push(`<option value="after:${i}">After Paragraph ${i + 1}: "${esc(preview)}${preview.length >= 56 ? "…" : ""}"</option>`);
  });
  opts.push(`<option value="end">At End of Article</option>`);

  ipmPosition.innerHTML = opts.join("");
  if (preferCursor && hasValidCursor) {
    ipmPosition.value = "cursor";
  } else if (blocks.length >= 2) {
    ipmPosition.value = `after:${Math.floor(blocks.length / 2) - 1}`;
  } else {
    ipmPosition.value = "end";
  }
}

function insertInlinePhotoAfterBlock(blockIdx, url, caption = "", credit = "", layout = "center") {
  if (!richEditor || !url) return null;
  const blocks = getEditorParagraphBlocks();
  const temp = document.createElement("div");
  temp.innerHTML = buildInlineFigureHTML(url, caption, credit, layout).trim();
  const fig = temp.querySelector("figure");
  const trail = temp.querySelector("p");
  if (!fig) return null;

  const anchor = blocks[blockIdx];
  if (anchor && anchor.parentNode) {
    anchor.parentNode.insertBefore(fig, anchor.nextSibling);
    if (trail) anchor.parentNode.insertBefore(trail, fig.nextSibling);
  } else {
    richEditor.appendChild(fig);
    if (trail) richEditor.appendChild(trail);
  }

  decorateInlineFigures();
  syncHidden();
  saveDraft();
  try {
    fig.scrollIntoView({ behavior: "smooth", block: "center" });
  } catch {}
  showUploadStatus("✓ Photo added to your story", "success");
  return fig;
}

function autoPlaceGalleryPhotosInBody() {
  if (!richEditor || uploadedImages.length < 2) return;
  // Find which gallery photos (#2..#N) are not yet placed in the article body
  const existingSrcs = new Set(
    Array.from(richEditor.querySelectorAll("figure.article-inline-image img")).map(im => im.getAttribute("src") || "")
  );
  const toPlace = uploadedImages.slice(1).filter(img => img.url && !existingSrcs.has(img.url));
  if (!toPlace.length) {
    showUploadStatus("✓ All additional gallery photos are already placed inside the article body.", "success");
    try { richEditor.scrollIntoView({ behavior: "smooth", block: "center" }); } catch {}
    return;
  }

  const blocks = getEditorParagraphBlocks();
  if (blocks.length < 2) {
    toPlace.forEach(img => insertInlinePhotoAfterBlock(blocks.length - 1, img.url, img.caption, img.credit, "center"));
    return;
  }

  const total = blocks.length;
  const step = total / (toPlace.length + 1);
  // Insert in reverse order so earlier block anchors don't shift
  for (let i = toPlace.length - 1; i >= 0; i--) {
    const img = toPlace[i];
    const targetIdx = Math.min(total - 1, Math.max(0, Math.round(step * (i + 1)) - 1));
    const anchor = blocks[targetIdx];
    if (!anchor || !anchor.parentNode) continue;
    const temp = document.createElement("div");
    temp.innerHTML = buildInlineFigureHTML(img.url, img.caption, img.credit, "center").trim();
    const fig = temp.querySelector("figure");
    if (fig) anchor.parentNode.insertBefore(fig, anchor.nextSibling);
  }

  decorateInlineFigures();
  syncHidden();
  saveDraft();
  showUploadStatus(`✓ Placed ${toPlace.length} photo(s) evenly across the middle of your article!`, "success");
  try { richEditor.scrollIntoView({ behavior: "smooth", block: "start" }); } catch {}
}

if (autoPlacePhotosBtn) {
  autoPlacePhotosBtn.addEventListener("click", autoPlaceGalleryPhotosInBody);
}

function openInlinePhotoModal(opts = {}) {
  if (!ipmModal) return;
  editingFigureEl = opts.figureEl || null;
  ipmSelectedUrl = "";

  if (ipmUploadStatus) { ipmUploadStatus.hidden = true; ipmUploadStatus.textContent = ""; }
  if (ipmUrlInput) ipmUrlInput.value = "";
  if (ipmCaption) ipmCaption.value = opts.caption || "";
  if (ipmCredit) ipmCredit.value = opts.credit || "";
  if (ipmLayout) ipmLayout.value = opts.layout || "center";

  if (editingFigureEl) {
    if (ipmPositionWrap) ipmPositionWrap.hidden = true;
    const img = editingFigureEl.querySelector("img");
    const capEl = editingFigureEl.querySelector("figcaption");
    const credEl = editingFigureEl.querySelector(".photo-credit");
    const creditText = credEl ? credEl.textContent.trim() : "";
    let captionText = "";
    if (capEl) {
      const cloneCap = capEl.cloneNode(true);
      cloneCap.querySelectorAll(".photo-credit").forEach(el => el.remove());
      captionText = cloneCap.textContent.trim();
    }
    const cls = editingFigureEl.className || "";
    const alignMatch = cls.match(/align-(center|wide|left|right)/);
    if (ipmTitle) ipmTitle.textContent = "Edit Inline Story Photo";
    if (ipmInsertBtn) ipmInsertBtn.textContent = "✓ Save Photo Changes";
    if (ipmCaption) ipmCaption.value = captionText;
    if (ipmCredit) ipmCredit.value = creditText;
    if (ipmLayout) ipmLayout.value = alignMatch ? alignMatch[1] : "center";
    setIpmSelectedPhoto(img ? img.getAttribute("src") : "");
    switchIpmTab(uploadedImages.length ? "gallery" : "upload");
  } else {
    if (ipmPositionWrap) ipmPositionWrap.hidden = false;
    populateIpmPositions(opts.preferCursor !== false);
    if (ipmTitle) ipmTitle.textContent = "Insert Photo in Story";
    if (ipmInsertBtn) ipmInsertBtn.textContent = "📷 Insert Photo into Story";
    if (opts.url) {
      setIpmSelectedPhoto(opts.url, opts.caption || "", opts.credit || "");
      switchIpmTab("gallery");
    } else {
      setIpmSelectedPhoto("");
      switchIpmTab("upload");
    }
  }

  renderIpmGallery();
  ipmModal.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeInlinePhotoModal() {
  if (!ipmModal) return;
  ipmModal.hidden = true;
  document.body.style.overflow = "";
  editingFigureEl = null;
}

if (ipmClose) ipmClose.addEventListener("click", closeInlinePhotoModal);
if (ipmCancel) ipmCancel.addEventListener("click", closeInlinePhotoModal);
if (ipmModal) {
  ipmModal.addEventListener("click", e => {
    if (e.target === ipmModal) closeInlinePhotoModal();
  });
}
ipmTabs.forEach(tab => {
  tab.addEventListener("click", () => switchIpmTab(tab.dataset.ipmTab));
});

async function safeParseUploadJson(res) {
  const txt = await res.text();
  try {
    return JSON.parse(txt);
  } catch {
    if (res.status === 413) {
      throw new Error("Photo is too large for server limit (4.5MB). Please try a smaller photo.");
    }
    throw new Error(txt ? txt.slice(0, 140) : `HTTP ${res.status}`);
  }
}

async function getBrowserImageDims(fileOrUrl) {
  try {
    const isFile = typeof File !== "undefined" && fileOrUrl instanceof File;
    const src = isFile ? URL.createObjectURL(fileOrUrl) : String(fileOrUrl || "");
    if (!src) return null;
    try {
      const dims = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve({ width: el.naturalWidth || el.width || 1200, height: el.naturalHeight || el.height || 630 });
        el.onerror = reject;
        el.src = src;
      });
      return dims;
    } finally {
      if (isFile) URL.revokeObjectURL(src);
    }
  } catch {
    return null;
  }
}

async function compressImageFile(file) {
  if (!file) return file;
  const maxRaw = 50 * 1024 * 1024;
  if (file.size > maxRaw) {
    throw new Error(`File "${file.name}" is over 50MB limit`);
  }
  const type = (file.type || "").toLowerCase();
  const isImage = type.startsWith("image/") || /\.(jpe?g|png|webp|gif|avif|heic|heif)$/i.test(file.name || "");
  if (!isImage) {
    throw new Error(`File "${file.name}" is not a supported image format`);
  }
  // Upload files <= 3.8MB directly so server (sharp) reduces MP reliably without mobile canvas blanks!
  if (file.size <= 3.8 * 1024 * 1024) {
    return file;
  }

  // Downscale >3.8MB phone photos to fit serverless 4.5MB body limit (falls back to direct Blob upload if canvas fails)
  try {
    const objUrl = URL.createObjectURL(file);
    let img;
    try {
      img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = objUrl;
      });
    } finally {
      URL.revokeObjectURL(objUrl);
    }
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) throw new Error("Empty image dimensions");

    const MAX_DIM = 1600;
    const scale = Math.max(srcW, srcH) > MAX_DIM ? MAX_DIM / Math.max(srcW, srcH) : 1;
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise(res => canvas.toBlob(res, "image/jpeg", 0.85));
    if (!blob || blob.size < 4096) {
      return file;
    }
    const baseName = (file.name || "photo").replace(/\.[^.]+$/, "");
    return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

async function uploadMediaFile(rawFile) {
  if (!rawFile) return null;
  const file = await compressImageFile(rawFile);

  // If file is still > 3.8MB (e.g. mobile HEIC or canvas fallback), upload directly to Vercel Blob CDN
  if (file.size > 3.8 * 1024 * 1024 && typeof window !== "undefined" && typeof window.__rydaDirectBlobUpload === "function") {
    const blob = await window.__rydaDirectBlobUpload(file, writerToken);
    const dims = await getBrowserImageDims(file);
    return {
      url: blob.url,
      width: dims?.width || 1200,
      height: dims?.height || 630,
      type: blob.contentType || file.type || "image/jpeg",
    };
  }

  const formData = new FormData();
  formData.append("files", file);
  formData.append("token", writerToken);

  const res = await fetch("/api/upload", { method: "POST", body: formData });
  const data = await safeParseUploadJson(res);
  if (!res.ok || !data.success) throw new Error(data.error || "Upload failed");

  const firstMedia = (data.media && data.media[0]) || {};
  return {
    url: (data.urls && data.urls[0]) || data.url || firstMedia.url,
    width: firstMedia.width || data.width || 1200,
    height: firstMedia.height || data.height || 630,
    type: firstMedia.type || data.type || "image/jpeg",
  };
}

async function uploadSingleInlineFile(rawFile) {
  const uploaded = await uploadMediaFile(rawFile);
  if (uploaded?.url) {
    uploadedImages.push({
      url: uploaded.url,
      caption: "",
      credit: "",
      width: uploaded.width,
      height: uploaded.height,
      type: uploaded.type,
    });
    renderGallery();
  }
  return uploaded?.url || null;
}

if (ipmFileInput) {
  ipmFileInput.addEventListener("change", async () => {
    const file = ipmFileInput.files && ipmFileInput.files[0];
    if (!file) return;
    if (ipmUploadStatus) {
      ipmUploadStatus.hidden = false;
      ipmUploadStatus.className = "ipm-status is-loading";
      ipmUploadStatus.textContent = `↑ Uploading "${file.name}"...`;
    }
    try {
      const url = await uploadSingleInlineFile(file);
      if (ipmUploadStatus) {
        ipmUploadStatus.className = "ipm-status success";
        ipmUploadStatus.textContent = "✓ Photo uploaded! Add a caption below and click Insert.";
      }
      setIpmSelectedPhoto(url);
    } catch (err) {
      if (ipmUploadStatus) {
        ipmUploadStatus.className = "ipm-status error";
        ipmUploadStatus.textContent = "✗ " + (err.message || "Upload failed");
      }
    } finally {
      ipmFileInput.value = "";
    }
  });
}

if (ipmDropzone) {
  ipmDropzone.addEventListener("dragover", e => { e.preventDefault(); ipmDropzone.classList.add("is-dragover"); });
  ipmDropzone.addEventListener("dragleave", () => ipmDropzone.classList.remove("is-dragover"));
  ipmDropzone.addEventListener("drop", async e => {
    e.preventDefault();
    ipmDropzone.classList.remove("is-dragover");
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file) return;
    if (ipmUploadStatus) {
      ipmUploadStatus.hidden = false;
      ipmUploadStatus.className = "ipm-status is-loading";
      ipmUploadStatus.textContent = `↑ Uploading "${file.name}"...`;
    }
    try {
      const url = await uploadSingleInlineFile(file);
      if (ipmUploadStatus) {
        ipmUploadStatus.className = "ipm-status success";
        ipmUploadStatus.textContent = "✓ Photo uploaded! Add a caption below and click Insert.";
      }
      setIpmSelectedPhoto(url);
    } catch (err) {
      if (ipmUploadStatus) {
        ipmUploadStatus.className = "ipm-status error";
        ipmUploadStatus.textContent = "✗ " + (err.message || "Upload failed");
      }
    }
  });
}

if (ipmUrlLoad && ipmUrlInput) {
  ipmUrlLoad.addEventListener("click", () => {
    const u = ipmUrlInput.value.trim();
    if (!u) return;
    if (!u.startsWith("http://") && !u.startsWith("https://") && !u.startsWith("/api/")) {
      alert("Please enter a valid HTTP, HTTPS, or /api/ image URL.");
      return;
    }
    if (!uploadedImages.some(x => x.url === u)) {
      uploadedImages.push({ url: u, caption: "", credit: "" });
      renderGallery();
    }
    setIpmSelectedPhoto(u);
  });
}

if (ipmInsertBtn) {
  ipmInsertBtn.addEventListener("click", () => {
    if (!ipmSelectedUrl) return;
    const cap = (ipmCaption?.value || "").trim();
    const cred = (ipmCredit?.value || "").trim();
    const layout = ipmLayout?.value || "center";

    // Sync caption/credit back to gallery entry if present
    const matchGal = uploadedImages.find(x => x.url === ipmSelectedUrl);
    if (matchGal) {
      if (cap && !matchGal.caption) matchGal.caption = cap;
      if (cred && !matchGal.credit) matchGal.credit = cred;
      renderGallery();
    }

    if (editingFigureEl) {
      const tmp = document.createElement("div");
      tmp.innerHTML = buildInlineFigureHTML(ipmSelectedUrl, cap, cred, layout);
      const newFig = tmp.querySelector("figure");
      if (newFig && editingFigureEl.parentNode) {
        editingFigureEl.parentNode.replaceChild(newFig, editingFigureEl);
        decorateInlineFigures();
        syncHidden();
        saveDraft();
        showUploadStatus("✓ Inline photo updated", "success");
      }
      } else {
        const pos = ipmPosition?.value || "cursor";
        if (pos === "cursor") {
          insertInlinePhotoIntoBody(ipmSelectedUrl, cap, cred, layout);
        } else if (pos.startsWith("after:")) {
          const bIdx = parseInt(pos.split(":")[1], 10);
          insertInlinePhotoAfterBlock(bIdx, ipmSelectedUrl, cap, cred, layout);
        } else {
          const blocks = getEditorParagraphBlocks();
          insertInlinePhotoAfterBlock(blocks.length - 1, ipmSelectedUrl, cap, cred, layout);
        }
      }
      closeInlinePhotoModal();
  });
}

function wrapBlock(tag) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  const block = document.createElement(tag);
  block.appendChild(range.extractContents());
  range.insertNode(block);
  sel.collapse(block, block.childNodes.length);
}

function syncHidden() {
  if (contentHidden && richEditor) contentHidden.value = getCleanEditorHTML();
}

function updateToolbarState() {
  toolBtns.forEach(btn => {
    const cmd = btn.dataset.cmd;
    if (cmd === "bold" || cmd === "italic" || cmd === "underline") {
      btn.classList.toggle("is-active", document.queryCommandState(cmd));
    }
  });
}

if (richEditor) {
  richEditor.addEventListener("input", () => { saveEditorSelection(); syncHidden(); saveDraft(); });
  richEditor.addEventListener("keyup", () => { saveEditorSelection(); updateToolbarState(); });
  richEditor.addEventListener("mouseup", () => { saveEditorSelection(); updateToolbarState(); });
  richEditor.addEventListener("touchend", () => { setTimeout(saveEditorSelection, 20); });
  richEditor.addEventListener("focus", saveEditorSelection);
  richEditor.addEventListener("blur", saveEditorSelection);
  richEditor.addEventListener("keydown", e => {
    if (e.key === "Tab") { e.preventDefault(); document.execCommand("insertText", false, "    "); }
  });

  // Direct image paste inside rich editor (handles file paste AND HTML data:image paste)
  richEditor.addEventListener("paste", async e => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find(it => it.type && it.type.startsWith("image/"));
    if (imgItem) {
      e.preventDefault();
      saveEditorSelection();
      const file = imgItem.getAsFile();
      if (!file) return;
      showUploadStatus("↑ Uploading pasted photo...", "loading");
      try {
        const url = await uploadSingleInlineFile(file);
        if (url) {
          insertInlinePhotoIntoBody(url, "", "");
          showUploadStatus("✓ Pasted photo inserted at cursor! Click '✏️ Edit Caption & Size' to add a caption.", "success");
        }
      } catch (err) {
        showUploadStatus("✗ " + (err.message || "Paste upload failed"), "error");
      }
      return;
    }

    // After rich-HTML paste, automatically convert any pasted data:image/... into cloud-hosted URLs
    setTimeout(async () => {
      if (!richEditor) return;
      const dataImgs = Array.from(richEditor.querySelectorAll('img[src^="data:image/"]'));
      if (!dataImgs.length) return;
      showUploadStatus(`↑ Uploading ${dataImgs.length} pasted image(s) to cloud...`, "loading");
      for (const im of dataImgs) {
        try {
          const resData = await fetch(im.src);
          const blob = await resData.blob();
          const f = new File([blob], "pasted-photo.jpg", { type: blob.type || "image/jpeg" });
          const url = await uploadSingleInlineFile(f);
          if (url) im.src = url;
        } catch {}
      }
      syncHidden();
      saveDraft();
      showUploadStatus("✓ Pasted image(s) saved to cloud storage", "success");
    }, 80);
  });

  // Direct image drag-and-drop inside rich editor at drop point
  richEditor.addEventListener("dragover", e => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")) {
      e.preventDefault();
      richEditor.classList.add("is-drop-target");
    }
  });
  richEditor.addEventListener("dragleave", () => richEditor.classList.remove("is-drop-target"));
  richEditor.addEventListener("drop", async e => {
    richEditor.classList.remove("is-drop-target");
    const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type && f.type.startsWith("image/"));
    if (!files.length) return;
    e.preventDefault();

    // Place caret at drop coordinates if browser supports it
    if (document.caretRangeFromPoint) {
      const dropRange = document.caretRangeFromPoint(e.clientX, e.clientY);
      if (dropRange && richEditor.contains(dropRange.commonAncestorContainer)) {
        savedRange = dropRange;
      }
    }
    showUploadStatus(`↑ Uploading ${files.length} dropped photo(s)...`, "loading");
    for (const file of files) {
      try {
        const url = await uploadSingleInlineFile(file);
        if (url) insertInlinePhotoIntoBody(url, "", "");
      } catch (err) {
        showUploadStatus("✗ " + (err.message || "Drop upload failed"), "error");
      }
    }
  });
}

document.addEventListener("selectionchange", () => {
  if (document.activeElement === richEditor) saveEditorSelection();
});

// ─── Character counter ────────────────────────────────────
const charCountEls = document.querySelectorAll(".char-count[data-field]");

function updateCharCount(el) {
  const field = document.getElementById(el.dataset.field);
  if (!field) return;
  const max = parseInt(el.dataset.max, 10);
  const len = field.value.length;
  el.textContent = `${len} / ${max}`;
  el.classList.toggle("is-near", len > max * 0.85);
  el.classList.toggle("is-over", len > max);
}

charCountEls.forEach(el => {
  const field = document.getElementById(el.dataset.field);
  if (field) {
    field.addEventListener("input", () => updateCharCount(el));
    updateCharCount(el);
  }
});

// ─── Multi-Photo Gallery Management ─────────────────────
function renderGallery() {
  if (!galleryGrid) return;
  galleryGrid.innerHTML = "";

  if (!uploadedImages || uploadedImages.length === 0) {
    galleryGrid.innerHTML = '<div class="gallery-empty">No photos added yet. Drag and drop photos above.</div>';
    if (galleryCount) galleryCount.textContent = "0 photos added";
    if (featuredImgHidden) featuredImgHidden.value = "";
    if (autoPlacePhotosBtn) autoPlacePhotosBtn.hidden = true;
    saveDraft();
    return;
  }

  if (galleryCount) galleryCount.textContent = `${uploadedImages.length} photo${uploadedImages.length > 1 ? "s" : ""} added`;
  if (featuredImgHidden) featuredImgHidden.value = uploadedImages[0]?.url || "";
  if (autoPlacePhotosBtn) autoPlacePhotosBtn.hidden = uploadedImages.length < 2;

  uploadedImages.forEach((imgObj, idx) => {
    const item = document.createElement("div");
    item.className = `gallery-item${idx === 0 ? " is-cover" : ""}`;
    item.innerHTML = `
      <div class="gallery-thumb-wrap">
        <img src="${esc(imgObj.url)}" class="gallery-thumb" alt="Photo ${idx + 1}">
        ${idx === 0 ? '<span class="gallery-cover-badge">★ Cover</span>' : ''}
      </div>
      <div class="gallery-caption-wrap">
        <input type="text" class="gallery-caption-input" placeholder="Caption (what is in the photo?)" value="${esc(imgObj.caption || '')}" data-caption-idx="${idx}">
        <input type="text" class="gallery-credit-input" placeholder="Photo by (optional)" value="${esc(imgObj.credit || '')}" data-credit-idx="${idx}">
      </div>
      <div class="gallery-item-actions">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${idx !== 0 ? `<button type="button" class="gallery-btn" data-act="make-cover" data-idx="${idx}">Make cover</button>` : '<span></span>'}
          <button type="button" class="gallery-btn gallery-btn-insert" data-act="insert-body" data-idx="${idx}" title="Put this photo in your story where your cursor is">Put in story</button>
        </div>
        <div style="display:flex;gap:4px;">
          ${idx > 0 ? `<button type="button" class="gallery-btn" data-act="move-left" data-idx="${idx}" title="Move left">←</button>` : ''}
          ${idx < uploadedImages.length - 1 ? `<button type="button" class="gallery-btn" data-act="move-right" data-idx="${idx}" title="Move right">→</button>` : ''}
          <button type="button" class="gallery-btn gallery-btn-danger" data-act="remove" data-idx="${idx}" title="Remove photo">✕</button>
        </div>
      </div>
    `;
    galleryGrid.appendChild(item);
  });

  galleryGrid.querySelectorAll(".gallery-caption-input").forEach(inp => {
    inp.addEventListener("input", () => {
      const idx = parseInt(inp.dataset.captionIdx, 10);
      if (uploadedImages[idx]) {
        uploadedImages[idx].caption = inp.value;
        saveDraft();
      }
    });
  });

  galleryGrid.querySelectorAll(".gallery-credit-input").forEach(inp => {
    inp.addEventListener("input", () => {
      const idx = parseInt(inp.dataset.creditIdx, 10);
      if (uploadedImages[idx]) {
        uploadedImages[idx].credit = inp.value;
        saveDraft();
      }
    });
  });

  galleryGrid.querySelectorAll("[data-act]").forEach(btn => {
    btn.addEventListener("click", e => {
      e.preventDefault();
      const act = btn.dataset.act;
      const idx = parseInt(btn.dataset.idx, 10);

      if (act === "make-cover") {
        const item = uploadedImages.splice(idx, 1)[0];
        uploadedImages.unshift(item);
        renderGallery();
      } else if (act === "insert-body") {
        const img = uploadedImages[idx];
        if (img) {
          openInlinePhotoModal({ url: img.url, caption: img.caption, credit: img.credit, preferCursor: false });
        }
      } else if (act === "move-left" && idx > 0) {
        const temp = uploadedImages[idx];
        uploadedImages[idx] = uploadedImages[idx - 1];
        uploadedImages[idx - 1] = temp;
        renderGallery();
      } else if (act === "move-right" && idx < uploadedImages.length - 1) {
        const temp = uploadedImages[idx];
        uploadedImages[idx] = uploadedImages[idx + 1];
        uploadedImages[idx + 1] = temp;
        renderGallery();
      } else if (act === "remove") {
        uploadedImages.splice(idx, 1);
        renderGallery();
      }
    });
  });

  saveDraft();
}

// ─── Drag and drop & File Upload ──────────────────────────
async function handleFilesUpload(files) {
  if (!files || !files.length) return;

  let uploadedCount = 0;
  for (let i = 0; i < files.length; i++) {
    const rawFile = files[i];
    showUploadStatus(`↑ Optimizing & uploading photo ${i + 1} of ${files.length}...`, "loading");
    try {
      const uploaded = await uploadMediaFile(rawFile);
      if (uploaded?.url) {
        uploadedImages.push({
          url: uploaded.url,
          caption: "",
          credit: "",
          width: uploaded.width,
          height: uploaded.height,
          type: uploaded.type,
        });
        uploadedCount += 1;
        renderGallery();
        updateSeoPreviewAndScore();
      }
    } catch (err) {
      console.error("Upload error:", err);
      showUploadStatus(`✗ Upload error (${rawFile.name}): ${err.message || "Unknown error"}`, "error");
      return;
    }
  }

  if (uploadedCount > 0) {
    showUploadStatus(`✓ ${uploadedCount} photo(s) optimized & uploaded successfully`, "success");
  }
}

if (dropzone) {
  dropzone.addEventListener("dragover", e => {
    e.preventDefault();
    dropzone.classList.add("is-dragover");
  });

  dropzone.addEventListener("dragleave", () => {
    dropzone.classList.remove("is-dragover");
  });

  dropzone.addEventListener("drop", e => {
    e.preventDefault();
    dropzone.classList.remove("is-dragover");
    const files = Array.from(e.dataTransfer.files);
    handleFilesUpload(files);
  });
}

if (imgFileInput) {
  imgFileInput.addEventListener("change", async () => {
    const files = Array.from(imgFileInput.files || []);
    try {
      await handleFilesUpload(files);
    } finally {
      imgFileInput.value = "";
    }
  });
}

if (addUrlBtn && imgUrlInput) {
  addUrlBtn.addEventListener("click", () => {
    const url = imgUrlInput.value.trim();
    if (!url) return;
    if (!url.startsWith("http://") && !url.startsWith("https://") && !url.startsWith("/api/")) {
      showUploadStatus("✗ Please enter a valid HTTP or HTTPS image URL", "error");
      return;
    }
    uploadedImages.push({ url, caption: "", credit: "" });
    imgUrlInput.value = "";
    showUploadStatus("✓ Photo added to gallery", "success");
    renderGallery();
  });
}

// ─── Live SEO Preview & Checklist (Rank Math-Style) ────────
function updateSeoPreviewAndScore() {
  const titleVal = (document.getElementById("f-title")?.value || "").trim();
  const summaryVal = (document.getElementById("f-summary")?.value || "").trim();
  const seoTitleVal = (seoTitleInput?.value || "").trim();
  const seoDescVal = (seoDescInput?.value || "").trim();
  const rawSlugVal = (slugInput?.value || "").trim();
  const tagsList = normalizeTagsClient(document.getElementById("f-tags")?.value || "");
  const wordCount = countStoryWords();
  const hasH2 = !!(richEditor && richEditor.querySelector("h2, h3"));

  if (slugInput && !slugManuallyEdited && titleVal) {
    slugInput.value = slugifyClient(titleVal, false);
  }

  const effectiveSlug = slugifyClient(slugInput?.value || titleVal || "article-url-slug", false) || "article-url-slug";
  const effectiveTitle = seoTitleVal || titleVal || "Your article headline will appear here";
  const effectiveDesc = seoDescVal || summaryVal || "Your compelling 1–2 sentence article summary for Google, Facebook, WhatsApp, and X previews will appear here.";
  const trimmedDesc = effectiveDesc.length > 160 ? effectiveDesc.slice(0, 157).trim() + "…" : effectiveDesc;

  if (seoPreviewUrl) seoPreviewUrl.textContent = `https://rydarohingya.org/${effectiveSlug}`;
  if (seoPreviewTitle) seoPreviewTitle.textContent = effectiveTitle;
  if (seoPreviewDesc) seoPreviewDesc.textContent = trimmedDesc;
  if (seoDescCount) {
    const len = (seoDescInput?.value || "").length;
    seoDescCount.textContent = `${len} / 160`;
  }

  const checks = [
    { label: "Clean SEO URL", ok: effectiveSlug !== "article-url-slug" && effectiveSlug.length >= 8 },
    { label: "Headline", ok: titleVal.length >= 20 },
    { label: "Meta Summary (60–160)", ok: (seoDescVal || summaryVal).length >= 60 && (seoDescVal || summaryVal).length <= 180 },
    { label: "Cover Image", ok: uploadedImages.length > 0 },
    { label: `Tags (${tagsList.length})`, ok: tagsList.length >= 2 },
    { label: `${wordCount} words`, ok: wordCount >= 120 },
    { label: "Subheadings", ok: hasH2 },
  ];

  const passed = checks.filter(c => c.ok).length;
  const pct = Math.round((passed / checks.length) * 100);
  if (seoScorePill) {
    seoScorePill.textContent = `SEO Score: ${pct}/100`;
    seoScorePill.className = `seo-score-pill ${pct >= 75 ? "is-great" : "is-warn"}`;
  }
  if (seoChecklist) {
    seoChecklist.innerHTML = checks.map(c =>
      `<span class="seo-check-chip ${c.ok ? "is-pass" : "is-warn"}">${c.ok ? "✓" : "○"} ${esc(c.label)}</span>`
    ).join("");
  }
}

if (slugInput) {
  slugInput.addEventListener("input", () => {
    slugManuallyEdited = true;
    updateSeoPreviewAndScore();
  });
}
if (seoAutoSlugBtn) {
  seoAutoSlugBtn.addEventListener("click", () => {
    const t = document.getElementById("f-title")?.value || "";
    if (slugInput) slugInput.value = slugifyClient(t, false);
    slugManuallyEdited = false;
    updateSeoPreviewAndScore();
    saveDraft(false);
  });
}

// ─── Draft saving ─────────────────────────────────────────
// Words in the story itself, leaving out the photo buttons (Edit Caption, ↑, ↓...)
function countStoryWords() {
  if (!richEditor) return 0;
  const count = t => { t = (t || "").trim(); return t ? t.split(/\s+/).filter(Boolean).length : 0; };
  let words = count(richEditor.innerText);
  richEditor.querySelectorAll(".inline-fig-controls").forEach(el => { words -= count(el.innerText); });
  return Math.max(0, words);
}

function updateEditorWordCount() {
  if (!editorWordCount || !richEditor) return;
  const words = countStoryWords();
  const mins = Math.max(1, Math.ceil(words / 200));
  editorWordCount.textContent = `${words.toLocaleString("en-US")} word${words === 1 ? "" : "s"} · ${mins} min read`;
}

function buildCurrentDraftObj() {
  if (!postForm) return null;
  const fd = new FormData(postForm);
  const isMob = typeof navigator !== "undefined" && /mobi|android|iphone|ipad/i.test(navigator.userAgent || "");
  return {
    editingPostId,
    title: fd.get("title") || "",
    slug: fd.get("slug") || "",
    category: fd.get("category") || "",
    author: fd.get("author") || "",
    summary: fd.get("summary") || "",
    seoTitle: fd.get("seoTitle") || "",
    seoDescription: fd.get("seoDescription") || "",
    focusKeyword: fd.get("focusKeyword") || "",
    featured_image: uploadedImages[0]?.url || "",
    images: uploadedImages,
    tags: fd.get("tags") || "",
    content_html: getCleanEditorHTML(),
    device: isMob ? "Mobile" : "Desktop",
    updatedAt: Date.now(),
  };
}

function hasDraftContent(d) {
  if (!d) return false;
  const cleanHtml = (d.content_html || "").replace(/<[^>]*>/g, "").trim();
  return !!(
    (d.title && d.title.trim()) ||
    (d.summary && d.summary.trim()) ||
    cleanHtml ||
    (Array.isArray(d.images) && d.images.length > 0)
  );
}

async function syncDraftToCloud(immediate = false) {
  if (!writerToken || !postForm || editingPostId) return;
  const draft = buildCurrentDraftObj();
  if (!hasDraftContent(draft)) return;
  try {
    if (syncCloudNowBtn && immediate) syncCloudNowBtn.textContent = "☁️ Syncing…";
    const res = await fetch("/api/drafts", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-writer-token": writerToken,
      },
      body: JSON.stringify(draft),
    });
    if (res.ok && editorSaveStatus) {
      const now = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      editorSaveStatus.textContent = `☁️ Cloud saved ${now}`;
    }
    if (syncCloudNowBtn && immediate) {
      syncCloudNowBtn.textContent = "✓ Synced to Cloud";
      setTimeout(() => { syncCloudNowBtn.textContent = "☁️ Sync to Cloud"; }, 1800);
    }
  } catch {
    if (syncCloudNowBtn && immediate) syncCloudNowBtn.textContent = "☁️ Sync to Cloud";
  }
}

function saveDraft(syncNow = false) {
  if (!postForm) return;
  try {
    const draft = buildCurrentDraftObj();
    if (editingPostId) {
      // Edits to a published post never overwrite the new-post draft
      if (editBaseline && draftSignature(draft) === editBaseline) localStorage.removeItem(EDIT_DRAFT_KEY);
      else localStorage.setItem(EDIT_DRAFT_KEY, JSON.stringify(draft));
    } else {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    }
    if (editorSaveStatus) {
      const now = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      editorSaveStatus.textContent = `✓ Saved ${now}`;
    }
    updateEditorWordCount();
    updateSeoPreviewAndScore();
    if (editingPostId) {
      // cloud sync is only for new-post drafts
    } else if (syncNow) {
      clearTimeout(cloudDraftTimer);
      syncDraftToCloud(false);
    } else if (hasDraftContent(draft)) {
      clearTimeout(cloudDraftTimer);
      cloudDraftTimer = setTimeout(() => syncDraftToCloud(false), 1400);
    }
  } catch {}
}

function applyDraftObj(draft) {
  if (!draft || !postForm) return;
  editingPostId = draft.editingPostId || null;
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ""; };
  set("f-title", draft.title);
  set("f-slug", draft.slug);
  set("f-author", draft.author || "RYDA Team");
  set("f-summary", draft.summary);
  set("f-seo-title", draft.seoTitle);
  set("f-seo-description", draft.seoDescription);
  set("f-focus-keyword", draft.focusKeyword);
  set("f-tags", draft.tags);
  slugManuallyEdited = !!draft.slug;
  if (draft.category) {
    const sel = document.getElementById("f-category");
    if (sel) sel.value = draft.category;
  }
  if (draft.images && Array.isArray(draft.images)) {
    uploadedImages = draft.images.map(normalizeImageObj).filter(Boolean);
  } else if (draft.featured_image) {
    uploadedImages = [{ url: draft.featured_image, caption: "", credit: "" }];
  } else {
    uploadedImages = [];
  }
  renderGallery();
  if (richEditor) {
    richEditor.innerHTML = draft.content_html || "";
    decorateInlineFigures();
    syncHidden();
  }
  updateEditorWordCount();
  updateSeoPreviewAndScore();
  charCountEls.forEach(el => updateCharCount(el));
  if (editingPostId) {
    if (publishBtnText) publishBtnText.textContent = "Update Post";
    if (editingBanner) editingBanner.hidden = false;
    if (editingBannerTitle) editingBannerTitle.textContent = draft.title ? `"${draft.title}"` : editingPostId;
    if (editorPanelHeading) editorPanelHeading.textContent = "Edit Story or Article";
    if (editorPanelSub) editorPanelSub.textContent = `Editing: "${draft.title || editingPostId}". Make your changes and click Update Post below.`;
  } else {
    if (publishBtnText) publishBtnText.textContent = "Publish Post";
    if (editingBanner) editingBanner.hidden = true;
  }
}

function draftSignature(d) {
  if (!d) return "";
  return JSON.stringify([d.title, d.slug, d.category, d.author, d.summary, d.seoTitle, d.seoDescription,
    d.focusKeyword, d.tags, d.content_html, (d.images || []).map(i => [i.url, i.caption, i.credit])]);
}
function restoreDraft() {
  if (!postForm) return;
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) {
      const draft = JSON.parse(raw);
      if (draft && draft.editingPostId) {
        // Older versions stored post edits here: move them aside so a new post starts clean
        localStorage.setItem(EDIT_DRAFT_KEY, raw);
        localStorage.removeItem(DRAFT_KEY);
      } else {
        applyDraftObj(draft);
      }
    }
  } catch {}
  offerUnsavedEdit();
}

function offerUnsavedEdit() {
  if (!cloudDraftBanner || !cloudDraftDesc || editingPostId) return;
  try {
    const editRaw = localStorage.getItem(EDIT_DRAFT_KEY);
    if (!editRaw) return;
    const ed = JSON.parse(editRaw);
    if (!ed || !ed.editingPostId || !hasDraftContent(ed)) return;
    pendingCloudDraft = ed;
    pendingDraftIsEdit = true;
    const badge = cloudDraftBanner.querySelector(".cloud-draft-badge");
    if (badge) badge.textContent = "✏️ Unsaved changes";
    cloudDraftDesc.textContent = `You have unsaved changes to "${ed.title || "a published post"}".`;
    if (loadCloudDraftBtn) loadCloudDraftBtn.textContent = "Continue editing";
    if (dismissCloudBtn) dismissCloudBtn.textContent = "Discard changes";
    cloudDraftBanner.hidden = false;
  } catch {}
}

function resetCloudBannerLabels() {
  pendingDraftIsEdit = false;
  if (!cloudDraftBanner) return;
  const badge = cloudDraftBanner.querySelector(".cloud-draft-badge");
  if (badge) badge.textContent = "☁️ Cloud Draft Available";
  if (loadCloudDraftBtn) loadCloudDraftBtn.textContent = "Load Draft Here";
  if (dismissCloudBtn) dismissCloudBtn.textContent = "Dismiss";
}

async function checkCloudDraft() {
  if (!writerToken || editingPostId) return;
  try {
    const res = await fetch("/api/drafts", {
      headers: { "x-writer-token": writerToken },
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = await res.json();
    const cloud = data?.draft;
    if (!cloud || !hasDraftContent(cloud) || cloud.editingPostId) return;
    if (pendingDraftIsEdit) return;

    const localRaw = localStorage.getItem(DRAFT_KEY);
    const localDraft = localRaw ? JSON.parse(localRaw) : null;
    const localHasContent = hasDraftContent(localDraft);

    // If this device has no local draft (e.g. wrote on Mobile, opened Desktop), auto-load it!
    if (!localHasContent) {
      applyDraftObj(cloud);
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify(cloud)); } catch {}
      if (editorSaveStatus) {
        editorSaveStatus.textContent = `☁️ Loaded from ${cloud.device || "Cloud"}`;
      }
      showFeedback(`☁️ Loaded your saved draft from ${cloud.device || "Cloud"}.`, "success");
      return;
    }

    // Otherwise if cloud draft is newer and differs from local, offer 1-click load
    const localTs = Number(localDraft?.updatedAt || 0);
    const cloudTs = Number(cloud.updatedAt || 0);
    if (cloudTs > localTs + 3000 && cloud.content_html !== localDraft?.content_html) {
      resetCloudBannerLabels();
      pendingCloudDraft = cloud;
      if (cloudDraftBanner && cloudDraftDesc) {
        const when = cloudTs ? new Date(cloudTs).toLocaleString() : "recently";
        cloudDraftDesc.textContent = `"${cloud.title || "(Untitled)"}" saved from ${cloud.device || "another device"} (${when})`;
        cloudDraftBanner.hidden = false;
      }
    }
  } catch {}
}

if (loadCloudDraftBtn) {
  loadCloudDraftBtn.addEventListener("click", () => {
    if (!pendingCloudDraft) return;
    if (pendingDraftIsEdit) {
      const ed = pendingCloudDraft;
      applyDraftObj(ed);
      editBaseline = "";
      if (cloudDraftBanner) cloudDraftBanner.hidden = true;
      resetCloudBannerLabels();
      pendingCloudDraft = null;
      showFeedback(`Continuing your changes to "${ed.title || "this post"}".`, "success");
      return;
    }
    applyDraftObj(pendingCloudDraft);
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(pendingCloudDraft)); } catch {}
    if (cloudDraftBanner) cloudDraftBanner.hidden = true;
    showFeedback(`☁️ Loaded cloud draft from ${pendingCloudDraft.device || "Cloud"}.`, "success");
    pendingCloudDraft = null;
  });
}
if (dismissCloudBtn) {
  dismissCloudBtn.addEventListener("click", () => {
    if (pendingDraftIsEdit) {
      if (!confirm("Discard your unsaved changes to this post? The published post stays as it is.")) return;
      try { localStorage.removeItem(EDIT_DRAFT_KEY); } catch {}
      pendingCloudDraft = null;
      resetCloudBannerLabels();
    }
    if (cloudDraftBanner) cloudDraftBanner.hidden = true;
  });
}
if (syncCloudNowBtn) {
  syncCloudNowBtn.addEventListener("click", () => syncDraftToCloud(true));
}

if (postForm) {
  postForm.querySelectorAll("input, textarea, select").forEach(el => {
    el.addEventListener("input", () => saveDraft(false));
    el.addEventListener("change", () => saveDraft(false));
  });
}

// ─── Clear form ───────────────────────────────────────────
function resetEditorUI() {
  if (!postForm) return;
  postForm.reset();
  uploadedImages = [];
  editingPostId = null;
  slugManuallyEdited = false;
  renderGallery();
  if (publishBtnText) publishBtnText.textContent = "Publish Post";
  if (editingBanner) editingBanner.hidden = true;
  if (editingBannerTitle) editingBannerTitle.textContent = "";
  if (cloudDraftBanner) cloudDraftBanner.hidden = true;
  if (editorPanelHeading) editorPanelHeading.textContent = "Publish Story or Article";
  if (editorPanelSub) editorPanelSub.textContent = "Create rich articles, human stories, testimonies, statements, and field dispatches for the RYDA Newsroom.";
  if (richEditor) { richEditor.innerHTML = ""; syncHidden(); }
  if (formFeedback) { formFeedback.textContent = ""; formFeedback.className = "form-feedback"; }
  if (uploadStatus) { uploadStatus.textContent = ""; uploadStatus.hidden = true; }
  if (isEditorPreview) togglePreview();
  charCountEls.forEach(el => updateCharCount(el));
  updateSeoPreviewAndScore();
  updateEditorWordCount();
  editBaseline = "";
  resetCloudBannerLabels();
}

function clearForm() {
  if (!postForm) return;
  const wasEditing = !!editingPostId;
  resetEditorUI();
  if (wasEditing) {
    // Leaving an edit: drop its unsaved changes, bring back the new-post draft if there is one
    try { localStorage.removeItem(EDIT_DRAFT_KEY); } catch {}
    restoreDraft();
    return;
  }
  try { localStorage.removeItem(DRAFT_KEY); } catch {}
  if (writerToken) {
    fetch("/api/drafts", { method: "DELETE", headers: { "x-writer-token": writerToken } }).catch(() => {});
  }
}

// Start a clean new post without losing unsaved edits (they are offered back in a banner)
function startNewPost() {
  if (!postForm) return;
  resetEditorUI();
  restoreDraft();
}

if (draftClear) draftClear.addEventListener("click", () => {
  if (confirm("Clear the editor and discard the current draft?")) clearForm();
});

if (btnBackToAllPosts) btnBackToAllPosts.addEventListener("click", () => switchPanel("all-posts"));
if (topBackPostsBtn) topBackPostsBtn.addEventListener("click", () => switchPanel("all-posts"));
if (btnCancelEdit) btnCancelEdit.addEventListener("click", () => {
  if (confirm("Exit edit mode and start writing a new post?")) {
    clearForm();
    showFeedback("Exited edit mode. Ready to write a new post.", "success");
  }
});

// ─── Live Preview ─────────────────────────────────────────
function togglePreview() {
  isEditorPreview = !isEditorPreview;
  const fields = postForm ? Array.from(postForm.querySelectorAll(".field-group, .field-row")) : [];

  if (isEditorPreview) {
    buildPreview();
    if (postPreview) postPreview.hidden = false;
    if (previewBtn) previewBtn.hidden = true;
    if (previewClose) previewClose.hidden = false;
    fields.forEach(f => { f.style.display = "none"; });
  } else {
    if (postPreview) postPreview.hidden = true;
    if (previewBtn) previewBtn.hidden = false;
    if (previewClose) previewClose.hidden = true;
    fields.forEach(f => { f.style.display = ""; });
  }
}

function buildPreview() {
  const fd = new FormData(postForm);
  const title    = fd.get("title")?.toString().trim() || "(Untitled Story)";
  const category = fd.get("category")?.toString() || "General";
  const author   = fd.get("author")?.toString().trim() || "RYDA Team";
  const summary  = fd.get("summary")?.toString().trim() || "";
  const content  = getCleanEditorHTML();

  const prevBadge = document.getElementById("prev-badge");
  const prevTitle = document.getElementById("prev-title");
  const prevMeta = document.getElementById("prev-meta");
  const prevSummary = document.getElementById("prev-summary");
  const prevBody = document.getElementById("prev-body");

  if (prevBadge) prevBadge.textContent = category;
  if (prevTitle) prevTitle.textContent = title;
  if (prevMeta) prevMeta.textContent = `${author} · ${new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date())}`;
  if (prevSummary) prevSummary.textContent = summary;
  if (prevBody) prevBody.innerHTML = content || "<p><em>No content yet.</em></p>";

  const imgWrap = document.getElementById("prev-image-wrap");
  const img = document.getElementById("prev-image");
  if (uploadedImages.length > 0) {
    if (img) img.src = uploadedImages[0].url;
    if (imgWrap) imgWrap.hidden = false;
  } else {
    if (imgWrap) imgWrap.hidden = true;
  }

  const galWrap = document.getElementById("prev-gallery-wrap");
  const galGrid = document.getElementById("prev-gallery-grid");
  const galCount = document.getElementById("prev-gallery-count");
  if (uploadedImages.length > 1) {
    if (galCount) galCount.textContent = uploadedImages.length.toString();
    if (galGrid) {
      galGrid.innerHTML = uploadedImages.map(item => `
        <div class="preview-gallery-item">
          <div class="preview-gallery-thumb">
            <img src="${esc(item.url)}" alt="${esc(item.caption || 'Gallery photo')}">
          </div>
          ${item.caption ? `<div class="preview-gallery-cap">${esc(item.caption)}</div>` : ''}
        </div>
      `).join("");
    }
    if (galWrap) galWrap.hidden = false;
  } else if (galWrap) {
    galWrap.hidden = true;
  }
}

if (previewBtn)   previewBtn.addEventListener("click", togglePreview);
if (previewClose) previewClose.addEventListener("click", togglePreview);

// ─── Publish / Update via API ────────────────────────────
if (postForm) {
  postForm.addEventListener("submit", async e => {
    e.preventDefault();
    syncHidden();

    const fd = new FormData(postForm);
    const title   = fd.get("title")?.toString().trim();
    const summary = fd.get("summary")?.toString().trim();
    const content = (richEditor ? richEditor.innerText : fd.get("content")?.toString())?.trim();
    const contentHtml = getCleanEditorHTML().trim();

    if (!title) { showFeedback("Post headline is required.", "error"); return; }
    if (!summary) { showFeedback("A summary is required.", "error"); return; }
    if (!content) { showFeedback("Story body content cannot be empty.", "error"); return; }

    const tags = normalizeTagsClient((fd.get("tags") || "").toString());
    const cleanSlug = slugifyClient(fd.get("slug")?.toString() || title, false);
    const seoTitle = (fd.get("seoTitle") || "").toString().trim();
    const seoDescription = (fd.get("seoDescription") || "").toString().trim();
    const focusKeyword = (fd.get("focusKeyword") || "").toString().trim();

    setPublishLoading(true);
    showFeedback("", "");

    const isUpdate = !!editingPostId;
    const endpoint = "/api/posts";
    const method = isUpdate ? "PUT" : "POST";

    try {
      const payload = {
        title,
        slug: cleanSlug || undefined,
        category: fd.get("category")?.toString() || "Stories",
        author: fd.get("author")?.toString().trim() || "RYDA Team",
        summary,
        content: contentHtml,
        featured_image: uploadedImages[0]?.url || null,
        images: uploadedImages,
        tags,
        seoTitle: seoTitle || undefined,
        seoDescription: seoDescription || undefined,
        focusKeyword: focusKeyword || undefined,
      };

      if (isUpdate) payload.id = editingPostId;

      const res = await fetch(endpoint, {
        method,
        headers: {
          "Content-Type": "application/json",
          "x-writer-token": writerToken
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Publish failed");

      clearForm();
      // Show the message after clearing, so it isn't wiped straight away
      showFeedback(`✓ "${data.post?.title || title}" ${isUpdate ? 'updated' : 'published'} successfully.`, "success");
      try { formFeedback && formFeedback.scrollIntoView({ block: "center", behavior: "smooth" }); } catch {}
      if (!isUpdate) { try { localStorage.removeItem(DRAFT_KEY); } catch {} }
    } catch (err) {
      console.error("Publish error:", err);
      showFeedback("Failed: " + (err.message || "Unknown error"), "error");
    }

    setPublishLoading(false);
  });
}

function setPublishLoading(loading) {
  if (!publishBtn) return;
  publishBtn.disabled = loading;
  publishBtnText.hidden = loading;
  publishSpinner.hidden = !loading;
}

function showFeedback(msg, type) {
  if (!formFeedback) return;
  formFeedback.textContent = msg;
  formFeedback.className = `form-feedback${type ? " " + type : ""}`;
}

// ─── Fetch posts from API ────────────────────────────────
async function fetchPosts() {
  if (!postsList) return;
  postsList.innerHTML = '<div class="posts-loading">Loading published stories and articles...</div>';

  try {
    const [res, viewsRes] = await Promise.all([
      fetch("/api/posts", { cache: "no-store" }),
      fetch("/api/views?all=1", { cache: "no-store" }).catch(() => null),
    ]);
    if (!res.ok) throw new Error("Failed to fetch");

    const data = await res.json();
    allPosts = Array.isArray(data) ? data : (data.posts || []);
    try { postViewMap = viewsRes && viewsRes.ok ? await viewsRes.json() : {}; } catch { postViewMap = {}; }
    renderPostsList(allPosts);
  } catch (err) {
    console.error("Fetch error:", err);
    postsList.innerHTML = '<div class="posts-empty">Could not load posts. ' + esc(err.message) + '</div>';
  }
}

function renderPostsList(posts) {
  if (!postsList) return;
  const search = (postsSearch?.value || "").toLowerCase().trim();
  const catVal = (postsCatFilter?.value || "").toLowerCase().trim();

  if (postsSummaryBar) {
    const totalViews = posts.reduce((acc, p) => acc + Number(postViewMap[p.id] || 0), 0);
    const storyCount = posts.filter(p => (p.category || "").toLowerCase().includes("stor")).length;
    const photoCount = posts.reduce((acc, p) => acc + ((p.images && p.images.length) || (p.featured_image ? 1 : 0)), 0);
    postsSummaryBar.innerHTML = `
      <span class="psb-pill"><strong>${posts.length}</strong> Total Posts</span>
      <span class="psb-pill"><strong>${storyCount}</strong> Stories</span>
      <span class="psb-pill"><strong>${photoCount}</strong> Photos</span>
      <span class="psb-pill"><strong>${totalViews.toLocaleString("en-US")}</strong> Total Views</span>
    `;
    postsSummaryBar.hidden = false;
  }

  const filtered = posts.filter(p => {
    const matchSearch = !search ||
      (p.title && p.title.toLowerCase().includes(search)) ||
      (p.category && p.category.toLowerCase().includes(search)) ||
      (p.author && p.author.toLowerCase().includes(search));
    const matchCat = !catVal || (p.category && p.category.toLowerCase().replace(/s$/, "") === catVal.replace(/s$/, ""));
    return matchSearch && matchCat;
  });

  if (!filtered.length) {
    postsList.innerHTML = '<div class="posts-empty">No posts match your search or category filter.</div>';
    return;
  }

  postsList.innerHTML = filtered
    .sort((a, b) => new Date(b.date || b.createdAt || 0) - new Date(a.date || a.createdAt || 0))
    .map(post => buildPostRow(post))
    .join("");

  postsList.querySelectorAll("[data-delete-id]").forEach(btn => {
    btn.addEventListener("click", () => confirmDelete(btn.dataset.deleteId, btn.dataset.deleteTitle));
  });

  postsList.querySelectorAll("[data-edit-id]").forEach(btn => {
    btn.addEventListener("click", () => loadPostForEdit(btn.dataset.editId));
  });

  postsList.querySelectorAll("[data-dup-id]").forEach(btn => {
    btn.addEventListener("click", () => duplicatePostToEditor(btn.dataset.dupId));
  });

  postsList.querySelectorAll("[data-copy-url]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const fullUrl = window.location.origin + btn.dataset.copyUrl;
      try {
        await navigator.clipboard.writeText(fullUrl);
        const old = btn.textContent;
        btn.textContent = "✓ Copied";
        setTimeout(() => { btn.textContent = old; }, 1600);
      } catch {
        prompt("Copy article URL:", fullUrl);
      }
    });
  });
}

function buildPostRow(post) {
  const dateStr = post.date || post.createdAt || "";
  const date = dateStr ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(dateStr)) : "No date";
  const titleSafe = esc(post.title);
  const catSafe   = esc(post.category);
  const authSafe  = esc(post.author);
  const imageCount = (post.images && post.images.length) || (post.featured_image ? 1 : 0);
  const thumbUrl = post.featured_image || (Array.isArray(post.images) && post.images[0]?.url) || "";
  const views = Number(postViewMap[post.id] || 0);
  const cleanSeg = String(post.slug || post.id || "").replace(/^\/+|\/+$/g, "").trim();
  const href = `/${encodeURIComponent(cleanSeg)}`;
  return `
  <div class="post-row post-row-with-thumb">
    <div class="post-row-thumb">
      ${thumbUrl ? `<img src="${esc(thumbUrl)}" alt="" loading="lazy">` : `<span class="post-row-thumb-empty">RYDA</span>`}
    </div>
    <div class="post-row-info">
      <span class="post-row-badge">${catSafe}</span> ${imageCount > 0 ? `<span class="post-row-badge" style="background:rgba(200,149,42,0.18);color:#C8952A;">${imageCount} photo${imageCount > 1 ? 's' : ''}</span>` : ''}
      <div class="post-row-title" title="${titleSafe}">${titleSafe}</div>
      <div class="post-row-meta">${authSafe} · ${esc(date)} · <span class="post-row-views">👁 ${views.toLocaleString("en-US")} view${views === 1 ? "" : "s"}</span></div>
    </div>
    <div class="post-row-actions">
      <a class="btn btn-outline btn-sm" href="${href}" target="_blank" rel="noopener">View ↗</a>
      <button class="btn btn-outline btn-sm" type="button" data-copy-url="${esc(href)}" title="Copy public article link">🔗 Copy</button>
      <button class="btn btn-outline btn-sm" type="button" data-edit-id="${esc(post.id)}">✏️ Edit</button>
      <button class="btn btn-outline btn-sm" type="button" data-dup-id="${esc(post.id)}" title="Clone into a new draft">📋 Clone</button>
      <button class="btn btn-danger" type="button"
        data-delete-id="${esc(post.id)}"
        data-delete-title="${titleSafe}">Delete</button>
    </div>
  </div>`;
}

async function duplicatePostToEditor(id) {
  await loadPostForEdit(id);
  editingPostId = null;
  slugManuallyEdited = false;
  const titleEl = document.getElementById("f-title");
  if (titleEl && titleEl.value) titleEl.value = `${titleEl.value} (Copy)`;
  if (slugInput && titleEl) slugInput.value = slugifyClient(titleEl.value, false);
  if (publishBtnText) publishBtnText.textContent = "Publish Post";
  if (editingBanner) editingBanner.hidden = true;
  if (editorPanelHeading) editorPanelHeading.textContent = "Publish Story or Article (Cloned Draft)";
  if (editorPanelSub) editorPanelSub.textContent = "Cloned from existing post — update details and publish as a new story.";
  updateSeoPreviewAndScore();
  saveDraft();
  showFeedback("Cloned post into a new draft. Edit and click Publish Post.", "success");
}

async function loadPostForEdit(id) {
  try {
    const res = await fetch(`/api/posts?id=${encodeURIComponent(id)}`, { cache: "no-store" });
    if (!res.ok) throw new Error("Failed to fetch post");
    const post = await res.json();

    editingPostId = post.id;
    const set = (elId, val) => { const el = document.getElementById(elId); if (el) el.value = val || ""; };

    set("f-title", post.title);
    set("f-slug", slugifyClient(post.slug || post.title, true));
    set("f-author", post.author);
    set("f-summary", post.summary);
    set("f-seo-title", post.seoTitle || "");
    set("f-seo-description", post.seoDescription || "");
    set("f-focus-keyword", post.focusKeyword || "");
    set("f-tags", normalizeTagsClient(post.tags).join(", "));
    slugManuallyEdited = true;

    const sel = document.getElementById("f-category");
    if (sel && post.category) sel.value = post.category;

    if (richEditor) {
      richEditor.innerHTML = post.content || "";
      decorateInlineFigures();
      syncHidden();
    }

    uploadedImages = Array.isArray(post.images) && post.images.length > 0
      ? post.images.map(normalizeImageObj).filter(Boolean)
      : (post.featured_image ? [{ url: post.featured_image, caption: "", credit: "" }] : []);

    renderGallery();
    updateEditorWordCount();
    charCountEls.forEach(el => updateCharCount(el));
    updateSeoPreviewAndScore();
    if (publishBtnText) publishBtnText.textContent = "Update Post";
    if (editingBanner) editingBanner.hidden = false;
    if (editingBannerTitle) editingBannerTitle.textContent = `"${post.title}"`;
    if (editorPanelHeading) editorPanelHeading.textContent = "Edit Story or Article";
    if (editorPanelSub) editorPanelSub.textContent = `Editing: "${post.title}". Make your changes and click Update Post below.`;

    editBaseline = draftSignature(buildCurrentDraftObj());
    try { localStorage.removeItem(EDIT_DRAFT_KEY); } catch {}
    if (cloudDraftBanner) cloudDraftBanner.hidden = true;
    resetCloudBannerLabels();
    switchPanel("new-post");
    window.scrollTo({ top: 0, behavior: "smooth" });
    showFeedback(`Editing post: "${post.title}"`, "success");
  } catch (err) {
    alert("Could not load post for editing: " + err.message);
  }
}

async function confirmDelete(id, title) {
  if (!confirm(`Delete post:\n"${title}"?\n\nThis cannot be undone.`)) return;

  const currentToken = writerToken || (typeof sessionStorage !== "undefined" ? sessionStorage.getItem(TOKEN_KEY) : "");
  const btn = document.querySelector(`[data-delete-id="${CSS.escape(id)}"]`);
  const originalText = btn ? btn.textContent : "Delete";
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Deleting…";
  }

  try {
    const res = await fetch(`/api/posts/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { "x-writer-token": currentToken }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Delete failed");

    allPosts = allPosts.filter(p => p.id !== id && p.slug !== id);
    renderPostsList(allPosts);

    if (editingPostId === id) {
      clearForm();
    }
  } catch (err) {
    if (btn) {
      btn.disabled = false;
      btn.textContent = originalText;
    }
    alert("Failed to delete post: " + (err.message || "Unknown error"));
  }
}


if (postsSearch) postsSearch.addEventListener("input", () => renderPostsList(allPosts));
if (postsCatFilter) postsCatFilter.addEventListener("change", () => renderPostsList(allPosts));
if (refreshPostsBtn) refreshPostsBtn.addEventListener("click", fetchPosts);
if (newPostQuickBtn) newPostQuickBtn.addEventListener("click", () => {
  if (editingPostId) startNewPost(); else clearForm();
  switchPanel("new-post");
});

// ─── Audience & Views Analytics ───────────────────────────
const analyticsRoot = document.getElementById("analytics-root");
const analyticsRange = document.getElementById("an-range");
const refreshAnalyticsBtn = document.getElementById("refresh-analytics");

const fmtN = (n) => Number(n || 0).toLocaleString("en-US");
const COUNTRY_NAMES = (() => {
  try { return new Intl.DisplayNames(["en"], { type: "region" }); } catch { return null; }
})();
const countryLabel = (code) => {
  if (!code) return "Unknown";
  let flag = "";
  try { flag = code.length === 2 ? String.fromCodePoint(...[...code.toUpperCase()].map(c => 127397 + c.charCodeAt(0))) + " " : ""; } catch {}
  let name = code;
  try { name = (COUNTRY_NAMES && COUNTRY_NAMES.of(code)) || code; } catch {}
  return flag + name;
};

async function fetchAnalytics() {
  if (!analyticsRoot) return;
  analyticsRoot.innerHTML = '<div class="posts-loading">Loading audience statistics…</div>';
  const days = analyticsRange ? analyticsRange.value : "14";
  const token = writerToken || (typeof sessionStorage !== "undefined" ? sessionStorage.getItem(TOKEN_KEY) : "") || "";
  try {
    const [statsRes, postsRes] = await Promise.all([
      fetch(`/api/views?stats=1&days=${encodeURIComponent(days)}`, { headers: { "x-writer-token": token }, cache: "no-store" }),
      allPosts.length ? Promise.resolve(null) : fetch("/api/posts"),
    ]);
    if (!statsRes.ok) throw new Error(statsRes.status === 401 ? "Unauthorized — please log in again." : "Failed to load statistics");
    const stats = await statsRes.json();
    if (postsRes && postsRes.ok) {
      const d = await postsRes.json();
      allPosts = Array.isArray(d) ? d : (d.posts || []);
    }
    renderAnalytics(stats);
  } catch (err) {
    analyticsRoot.innerHTML = '<div class="posts-empty">Could not load statistics. ' + esc(err.message) + '</div>';
  }
}

function barList(items, labelFn, emptyText) {
  if (!items || !items.length) return `<div class="an-empty">${esc(emptyText)}</div>`;
  const max = Math.max(...items.map(i => i.count), 1);
  return items.map(i => `
    <div class="an-bar-row">
      <div class="an-bar-label" title="${esc(labelFn(i.key))}">${esc(labelFn(i.key))}</div>
      <div class="an-bar-track"><div class="an-bar-fill" style="width:${Math.max(3, (i.count / max) * 100)}%"></div></div>
      <div class="an-bar-val">${fmtN(i.count)}</div>
    </div>`).join("");
}

function renderTrendChart(daily) {
  const W = 760, H = 220, padL = 40, padR = 12, padT = 16, padB = 30;
  const n = daily.length;
  const series = daily.map(d => ({ date: d.date, reads: d.article, pages: d.page + d.article, writer: d.writer, unique: d.unique }));
  const max = Math.max(5, ...series.map(s => s.pages));
  const niceMax = Math.ceil(max / 5) * 5;
  const x = (i) => padL + (n === 1 ? (W - padL - padR) / 2 : (i * (W - padL - padR)) / (n - 1));
  const y = (v) => padT + (H - padT - padB) * (1 - v / niceMax);
  const line = (key) => series.map((s, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(s[key]).toFixed(1)}`).join(" ");
  const area = (key) => `${line(key)} L${x(n - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
  const grid = [0, 0.25, 0.5, 0.75, 1].map(f => {
    const v = Math.round(niceMax * f);
    return `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" class="an-grid"/><text x="${padL - 8}" y="${y(v) + 4}" class="an-axis" text-anchor="end">${fmtN(v)}</text>`;
  }).join("");
  const step = Math.ceil(n / 7);
  const labels = series.map((s, i) => (i % step === 0 || i === n - 1)
    ? `<text x="${x(i)}" y="${H - 8}" class="an-axis" text-anchor="middle">${new Date(s.date + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}</text>` : "").join("");
  const dots = series.map((s, i) => `<circle cx="${x(i)}" cy="${y(s.reads)}" r="3.2" class="an-dot"><title>${s.date}\nArticle reads: ${fmtN(s.reads)}\nAll views: ${fmtN(s.pages)}\nUnique visitors: ${fmtN(s.unique)}\nWriter panel: ${fmtN(s.writer)}</title></circle>`).join("");
  return `
    <svg viewBox="0 0 ${W} ${H}" class="an-chart" role="img" aria-label="Daily views trend">
      <defs>
        <linearGradient id="anGradA" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#0FA693" stop-opacity="0.35"/><stop offset="100%" stop-color="#0FA693" stop-opacity="0"/></linearGradient>
        <linearGradient id="anGradB" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#C8952A" stop-opacity="0.18"/><stop offset="100%" stop-color="#C8952A" stop-opacity="0"/></linearGradient>
      </defs>
      ${grid}
      <path d="${area("pages")}" fill="url(#anGradB)"/>
      <path d="${line("pages")}" class="an-line-b"/>
      <path d="${area("reads")}" fill="url(#anGradA)"/>
      <path d="${line("reads")}" class="an-line-a"/>
      ${dots}
      ${labels}
    </svg>
    <div class="an-legend"><span><i style="background:#0FA693"></i>Article reads</span><span><i style="background:#C8952A"></i>All site views</span></div>`;
}

function renderAnalytics(s) {
  const t = s.totals || {};
  const daily = s.daily || [];
  const rangeReads = daily.reduce((a, d) => a + d.article, 0);
  const rangeViews = daily.reduce((a, d) => a + d.article + d.page, 0);
  const rangeWriter = daily.reduce((a, d) => a + d.writer, 0);
  const today = daily[daily.length - 1] || { article: 0, page: 0, writer: 0, unique: 0 };

  // Map post ids to titles
  const byId = {};
  allPosts.forEach(p => { if (p.id) byId[p.id] = p; if (p.slug) byId[p.slug] = p; });
  const posts = (s.posts || [])
    .filter(p => byId[p.id])
    .sort((a, b) => b.views - a.views);
  const avgPerArticle = posts.length ? Math.round(posts.reduce((a, p) => a + p.views, 0) / posts.length) : 0;
  const unread = allPosts.filter(p => !(s.posts || []).some(x => x.id === p.id)).length;

  const kpi = (label, value, sub, accent) => `
    <div class="an-kpi ${accent || ""}">
      <div class="an-kpi-label">${label}</div>
      <div class="an-kpi-value">${value}</div>
      <div class="an-kpi-sub">${sub}</div>
    </div>`;

  const rows = posts.slice(0, 25).map((p, i) => {
    const post = byId[p.id];
    const href = `/${encodeURIComponent(post.slug || post.id)}`;
    const share = t.articleViews ? ((p.views / t.articleViews) * 100).toFixed(1) : "0.0";
    return `
      <tr>
        <td class="an-rank">${i + 1}</td>
        <td class="an-title-cell"><a href="${href}" target="_blank" rel="noopener">${esc(post.title)}</a><span>${esc(post.category || "")} · ${esc(post.author || "RYDA Team")}</span></td>
        <td class="an-num"><strong>${fmtN(p.views)}</strong></td>
        <td class="an-num">${fmtN(p.unique)}</td>
        <td class="an-num">${p.week ? `<span class="an-up">+${fmtN(p.week)}</span>` : "—"}</td>
        <td class="an-num an-share"><div class="an-share-bar"><div style="width:${share}%"></div></div>${share}%</td>
      </tr>`;
  }).join("");

  analyticsRoot.innerHTML = `
    <div class="an-kpis">
      ${kpi("Article reads", fmtN(t.articleViews), `${fmtN(rangeReads)} in selected range · ${fmtN(today.article)} today`, "is-teal")}
      ${kpi("Unique readers", fmtN(t.uniqueReaders), "Distinct people who read at least one article", "is-gold")}
      ${kpi("Total site views", fmtN(t.allViews), `${fmtN(rangeViews)} in range · ${fmtN(t.uniqueVisitors)} unique visitors`)}
      ${kpi("Writer panel visits", fmtN(t.writerVisits), `${fmtN(rangeWriter)} in range · ${fmtN(t.uniqueWriters)} unique devices`)}
    </div>

    <div class="an-card">
      <div class="an-card-head"><h3>Daily traffic</h3><span class="an-muted">Hover points for details · UTC days</span></div>
      ${renderTrendChart(daily)}
    </div>

    <div class="an-card">
      <div class="an-card-head">
        <h3>Most-read articles</h3>
        <span class="an-muted">${fmtN(posts.length)} articles with readers · avg ${fmtN(avgPerArticle)} views/article${unread ? ` · ${unread} not yet read` : ""}</span>
      </div>
      ${rows ? `
      <div class="an-table-wrap">
        <table class="an-table">
          <thead><tr><th>#</th><th>Article</th><th class="an-num">Views</th><th class="an-num">Unique</th><th class="an-num">Last 7d</th><th class="an-num">Share</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>` : '<div class="an-empty">No article reads recorded yet. Views will appear here as soon as readers open articles.</div>'}
    </div>

    <div class="an-grid3">
      <div class="an-card"><div class="an-card-head"><h3>Traffic sources</h3></div>${barList(s.referrers, k => k, "No referral data yet.")}</div>
      <div class="an-card"><div class="an-card-head"><h3>Top countries</h3></div>${barList(s.countries, countryLabel, "No location data yet.")}</div>
      <div class="an-card"><div class="an-card-head"><h3>Devices</h3></div>${barList(s.devices, k => k, "No device data yet.")}
        <div class="an-card-head" style="margin-top:18px"><h3>Top pages</h3></div>${barList(s.topPages, k => k, "No page views yet.")}
      </div>
    </div>

    <p class="an-foot">Storage: <code>${esc(s.storage)}</code> · Updated ${esc(new Date(s.generatedAt).toLocaleString())} · Repeat visits to the same page within 30 minutes count once. Search-engine bots and link-preview crawlers are excluded.</p>
  `;
}

if (refreshAnalyticsBtn) refreshAnalyticsBtn.addEventListener("click", fetchAnalytics);
if (analyticsRange) analyticsRange.addEventListener("change", fetchAnalytics);

// ─── Inquiries & Messages Manager ─────────────────────────
async function fetchInquiriesCount() {
  if (!inquiriesCountBadge) return;
  try {
    const res = await fetch("/api/contact", {
      headers: { "x-writer-token": writerToken }
    });
    if (res.ok) {
      const data = await res.json();
      const count = (data.messages || []).length;
      if (count > 0) {
        inquiriesCountBadge.textContent = count.toString();
        inquiriesCountBadge.hidden = false;
      }
    }
  } catch {}
}

async function fetchInquiries() {
  if (!inquiriesList) return;
  inquiriesList.innerHTML = '<div class="posts-loading">Loading contact messages...</div>';

  try {
    const res = await fetch("/api/contact", {
      headers: { "x-writer-token": writerToken }
    });
    if (!res.ok) throw new Error("Unauthorized or failed to fetch");

    const data = await res.json();
    allInquiries = data.messages || [];
    renderInquiriesList(allInquiries);

    if (inquiriesCountBadge) {
      inquiriesCountBadge.textContent = allInquiries.length.toString();
      inquiriesCountBadge.hidden = allInquiries.length === 0;
    }
  } catch (err) {
    console.error("Fetch inquiries error:", err);
    inquiriesList.innerHTML = '<div class="posts-empty">Could not load inquiries. ' + esc(err.message) + '</div>';
  }
}

function renderInquiriesList(messages) {
  if (!inquiriesList) return;
  const search = (inquiriesSearch?.value || "").toLowerCase().trim();
  const filtered = search
    ? messages.filter(m =>
        m.name.toLowerCase().includes(search) ||
        m.email.toLowerCase().includes(search) ||
        m.message.toLowerCase().includes(search) ||
        (m.subject && m.subject.toLowerCase().includes(search))
      )
    : messages;

  if (!filtered.length) {
    inquiriesList.innerHTML = '<div class="posts-empty">No contact messages received yet.</div>';
    return;
  }

  inquiriesList.innerHTML = filtered.map(msg => {
    const date = msg.date ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(msg.date)) : "Unknown date";
    return `
      <div class="inquiry-card">
        <div class="inquiry-header">
          <div>
            <span class="inquiry-name">${esc(msg.name)}</span>
            <a href="mailto:${esc(msg.email)}" class="inquiry-email">📧 ${esc(msg.email)}</a>
          </div>
          <div class="inquiry-meta">
            <span class="inquiry-date">${esc(date)}</span>
            <a href="mailto:${esc(msg.email)}?subject=Re:%20${encodeURIComponent(msg.subject || 'RYDA Inquiry')}" class="btn btn-outline btn-sm">
              Reply via Email ✉️
            </a>
            <button type="button" class="btn btn-danger" data-del-inq="${esc(msg.id)}" title="Delete this message">Delete</button>
          </div>
        </div>
        <div class="inquiry-subject"><strong>Subject:</strong> ${esc(msg.subject || 'General Inquiry')}</div>
        <div class="inquiry-body">${esc(msg.message)}</div>
      </div>
    `;
  }).join("");

  inquiriesList.querySelectorAll("[data-del-inq]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.delInq;
      if (!id || !confirm("Delete this inquiry message?")) return;
      try {
        const res = await fetch(`/api/contact?id=${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: { "x-writer-token": writerToken }
        });
        if (!res.ok) throw new Error("Delete failed");
        allInquiries = allInquiries.filter(m => m.id !== id);
        renderInquiriesList(allInquiries);
        if (inquiriesCountBadge) {
          inquiriesCountBadge.textContent = String(allInquiries.length);
          inquiriesCountBadge.hidden = allInquiries.length === 0;
        }
      } catch (err) {
        alert("Failed to delete message: " + err.message);
      }
    });
  });
}

if (inquiriesSearch) inquiriesSearch.addEventListener("input", () => renderInquiriesList(allInquiries));
if (refreshInquiriesBtn) refreshInquiriesBtn.addEventListener("click", fetchInquiries);

// ─── Admin Tools, Health & Backup ─────────────────────────
async function refreshAdminHealth() {
  if (!adminHealthStatus) return;
  adminHealthStatus.innerHTML = "Checking live database, views, and cloud image storage…";
  const token = writerToken || (typeof sessionStorage !== "undefined" ? sessionStorage.getItem(TOKEN_KEY) : "") || "";
  try {
    const [postsRes, statsRes, storageRes] = await Promise.all([
      fetch("/api/posts", { cache: "no-store" }),
      fetch("/api/views?stats=1&days=14", { headers: { "x-writer-token": token }, cache: "no-store" }).catch(() => null),
      fetch("/api/admin/storage", { headers: { "x-writer-token": token }, cache: "no-store" }).catch(() => null),
    ]);
    const posts = postsRes.ok ? await postsRes.json() : [];
    const stats = statsRes && statsRes.ok ? await statsRes.json() : null;
    const stor = storageRes && storageRes.ok ? await storageRes.json() : null;
    allPosts = Array.isArray(posts) ? posts : [];
    const storageMode = stor?.hasBlob ? "Vercel Blob (1 GB CDN) + Redis" : (stats?.storage || stor?.storage || "unknown");
    const isPersistent = String(storageMode).toLowerCase().includes("redis") || stor?.hasBlob;
    const memText = stor?.memory?.usedHuman
      ? `${stor.memory.usedHuman}${stor.memory.maxHuman ? " / " + stor.memory.maxHuman : ""}`
      : `${stor?.storedImagesMB ?? "?"} MB`;
    const blobText = stor?.blobStats
      ? `${stor.blobStats.sizeMB} MB / ${stor.blobStats.quotaMB} MB (${stor.blobStats.count} files)`
      : (stor?.hasBlob ? "Connected" : "Not configured");
    const seoIssues = (stor?.seoStats?.legacySlugPosts || 0) + (stor?.seoStats?.messyTagPosts || 0);
    adminHealthStatus.innerHTML = `
      <div class="health-grid">
        <div class="health-stat">
          <span class="health-label">Storage Engine</span>
          <strong class="${isPersistent ? "health-ok" : "health-warn"}">${esc(storageMode)}</strong>
        </div>
        <div class="health-stat">
          <span class="health-label">Redis RAM</span>
          <strong>${esc(memText)} (${stor?.storedImages ?? 0} inline photos)</strong>
        </div>
        <div class="health-stat">
          <span class="health-label">Cloud Blob Storage</span>
          <strong class="health-ok">${esc(blobText)}</strong>
        </div>
        <div class="health-stat">
          <span class="health-label">Unused / Orphan Images</span>
          <strong class="${(stor?.orphanImages || 0) > 0 ? "health-warn" : "health-ok"}">${stor?.orphanImages ?? 0} (${stor?.orphanMB ?? 0} MB)</strong>
        </div>
        <div class="health-stat">
          <span class="health-label">SEO Status</span>
          <strong class="${seoIssues > 0 ? "health-warn" : "health-ok"}">${seoIssues > 0 ? `${stor?.seoStats?.legacySlugPosts || 0} legacy URLs` : "All Articles SEO Ready"}</strong>
        </div>
        <div class="health-stat">
          <span class="health-label">Active Posts &amp; Views</span>
          <strong>${allPosts.length} posts · ${fmtN(stats?.totals?.articleViews || 0)} views</strong>
        </div>
      </div>
    `;

    if (adminBrokenPosts) {
      const broken = stor?.brokenPosts || [];
      if (broken.length > 0) {
        adminBrokenPosts.hidden = false;
        adminBrokenPosts.innerHTML = `
          <div class="broken-posts-head">⚠️ ${broken.length} post(s) have missing/expired 404 image links:</div>
          <ul>
            ${broken.map(bp => `
              <li>
                <span>${esc(bp.title)} (${bp.missingImages.length} missing)</span>
                <button type="button" class="btn btn-outline btn-sm" data-admin-fix-id="${esc(bp.id)}">Edit Post</button>
              </li>
            `).join("")}
          </ul>
        `;
        adminBrokenPosts.querySelectorAll("[data-admin-fix-id]").forEach(btn => {
          btn.addEventListener("click", () => loadPostForEdit(btn.dataset.adminFixId));
        });
      } else {
        adminBrokenPosts.hidden = true;
        adminBrokenPosts.innerHTML = "";
      }
    }
  } catch (err) {
    adminHealthStatus.innerHTML = `<span style="color:var(--danger)">Could not check system status: ${esc(err.message)}</span>`;
  }
}

if (migrateBlobBtn) {
  migrateBlobBtn.addEventListener("click", async () => {
    if (!confirm("Move all images stored in Redis RAM over to persistent Vercel Blob CDN and free Redis memory?")) return;
    migrateBlobBtn.disabled = true;
    if (adminStorageFb) {
      adminStorageFb.hidden = false;
      adminStorageFb.className = "upload-status is-loading";
      adminStorageFb.textContent = "Migrating Redis images to Cloud Blob CDN (please wait)…";
    }
    try {
      const res = await fetch("/api/admin/storage", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-writer-token": writerToken },
        body: JSON.stringify({ action: "migrate-to-blob" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Migration failed");
      if (adminStorageFb) {
        adminStorageFb.className = "upload-status success";
        adminStorageFb.textContent = `✓ Migrated ${data.migratedCount} photo(s) to Cloud Blob, removed ${data.deletedOrphans} orphan(s), freed ${data.freedRedisMB} MB Redis RAM across ${data.updatedPosts} post(s).`;
      }
      refreshAdminHealth();
    } catch (err) {
      if (adminStorageFb) {
        adminStorageFb.className = "upload-status error";
        adminStorageFb.textContent = "✗ " + err.message;
      }
    } finally {
      migrateBlobBtn.disabled = false;
    }
  });
}

if (seoMigrateBtn) {
  seoMigrateBtn.addEventListener("click", async () => {
    if (!confirm("Upgrade all existing articles with clean SEO URLs, normalized tags, semantic paragraphs, and clean meta descriptions? (Old URLs will automatically redirect.)")) return;
    seoMigrateBtn.disabled = true;
    if (adminStorageFb) {
      adminStorageFb.hidden = false;
      adminStorageFb.className = "upload-status is-loading";
      adminStorageFb.textContent = "Upgrading all articles for Rank Math-grade SEO…";
    }
    try {
      const res = await fetch("/api/admin/storage", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-writer-token": writerToken },
        body: JSON.stringify({ action: "seo-migrate" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "SEO migration failed");
      if (adminStorageFb) {
        adminStorageFb.className = "upload-status success";
        adminStorageFb.textContent = `✓ Upgraded ${data.upgradedCount} of ${data.totalPosts} article(s) to clean SEO URLs, tags & structured HTML.`;
      }
      refreshAdminHealth();
    } catch (err) {
      if (adminStorageFb) {
        adminStorageFb.className = "upload-status error";
        adminStorageFb.textContent = "✗ " + err.message;
      }
    } finally {
      seoMigrateBtn.disabled = false;
    }
  });
}

if (optimizeExistingBtn) {
  optimizeExistingBtn.addEventListener("click", async () => {
    if (!confirm("Reduce MP & file size of all existing large photos in cloud storage without cropping?")) return;
    optimizeExistingBtn.disabled = true;
    if (adminStorageFb) {
      adminStorageFb.hidden = false;
      adminStorageFb.className = "upload-status is-loading";
      adminStorageFb.textContent = "Optimizing existing photos on server (please wait)…";
    }
    try {
      const res = await fetch("/api/admin/storage", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-writer-token": writerToken },
        body: JSON.stringify({ action: "optimize-existing" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Optimization failed");
      if (adminStorageFb) {
        adminStorageFb.className = "upload-status success";
        adminStorageFb.textContent = `✓ Optimized ${data.optimizedCount} photo(s): ${data.beforeMB} MB → ${data.afterMB} MB (saved ${data.savedMB} MB).`;
      }
      refreshAdminHealth();
    } catch (err) {
      if (adminStorageFb) {
        adminStorageFb.className = "upload-status error";
        adminStorageFb.textContent = "✗ " + err.message;
      }
    } finally {
      optimizeExistingBtn.disabled = false;
    }
  });
}

if (cleanupStorageBtn) {
  cleanupStorageBtn.addEventListener("click", async () => {
    if (!confirm("Delete unused/orphaned images from cloud storage that are NOT used in any active article?")) return;
    cleanupStorageBtn.disabled = true;
    if (adminStorageFb) {
      adminStorageFb.hidden = false;
      adminStorageFb.className = "upload-status is-loading";
      adminStorageFb.textContent = "Scanning and cleaning unused images…";
    }
    try {
      const res = await fetch("/api/admin/storage", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-writer-token": writerToken },
        body: JSON.stringify({ action: "cleanup" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cleanup failed");
      if (adminStorageFb) {
        adminStorageFb.className = "upload-status success";
        adminStorageFb.textContent = `✓ Removed ${data.deletedCount} unused image(s), freed ${data.freedMB} MB.`;
      }
      refreshAdminHealth();
    } catch (err) {
      if (adminStorageFb) {
        adminStorageFb.className = "upload-status error";
        adminStorageFb.textContent = "✗ " + err.message;
      }
    } finally {
      cleanupStorageBtn.disabled = false;
    }
  });
}

if (repairBrokenBtn) {
  repairBrokenBtn.addEventListener("click", async () => {
    if (!confirm("Remove broken 404 image links from affected posts so they don't show missing photo icons?")) return;
    repairBrokenBtn.disabled = true;
    try {
      const res = await fetch("/api/admin/storage", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-writer-token": writerToken },
        body: JSON.stringify({ action: "prune-broken" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Repair failed");
      if (adminStorageFb) {
        adminStorageFb.hidden = false;
        adminStorageFb.className = "upload-status success";
        adminStorageFb.textContent = `✓ Cleaned broken 404 image references across ${data.repairedPosts} post(s).`;
      }
      refreshAdminHealth();
    } catch (err) {
      if (adminStorageFb) {
        adminStorageFb.hidden = false;
        adminStorageFb.className = "upload-status error";
        adminStorageFb.textContent = "✗ " + err.message;
      }
    } finally {
      repairBrokenBtn.disabled = false;
    }
  });
}

// Protect mobile drafts when switching to camera/gallery app
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) saveDraft(true);
  });
  window.addEventListener("pagehide", () => saveDraft(true));
}

function downloadJsonFile(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

if (refreshHealthBtn) refreshHealthBtn.addEventListener("click", refreshAdminHealth);
if (exportPostsBtn) {
  exportPostsBtn.addEventListener("click", async () => {
    try {
      const res = await fetch("/api/posts", { cache: "no-store" });
      const data = await res.json();
      const dateTag = new Date().toISOString().slice(0, 10);
      downloadJsonFile(`ryda-posts-backup-${dateTag}.json`, data);
    } catch (err) {
      alert("Export failed: " + err.message);
    }
  });
}
if (exportInqBtn) {
  exportInqBtn.addEventListener("click", async () => {
    try {
      const res = await fetch("/api/contact", { headers: { "x-writer-token": writerToken }, cache: "no-store" });
      const data = await res.json();
      const dateTag = new Date().toISOString().slice(0, 10);
      downloadJsonFile(`ryda-inquiries-backup-${dateTag}.json`, data);
    } catch (err) {
      alert("Export failed: " + err.message);
    }
  });
}

function showUploadStatus(msg, type) {
  if (!uploadStatus) return;
  uploadStatus.textContent = msg;
  uploadStatus.hidden = false;
  uploadStatus.className = "upload-status " + (type || "");
  if (type === "loading") uploadStatus.classList.add("is-loading");
}


// ─── Quick photo sheet: add a photo exactly where you are writing ───
let wrSheet = null;
let wrSheetFile = null;
let wrSheetMode = "photo";

function cursorSpotText() {
  if (!richEditor || !savedRange || !richEditor.contains(savedRange.commonAncestorContainer)) return null;
  const block = getTopLevelEditorBlock(savedRange.startContainer);
  if (!block) return null;
  try {
    const before = document.createRange();
    before.setStart(block, 0);
    before.setEnd(savedRange.startContainer, savedRange.startOffset);
    const t = before.toString().replace(/\s+/g, " ").trim();
    if (t) return { kind: "after", text: t.length > 54 ? "…" + t.slice(-54) : t };
    const whole = (block.textContent || "").replace(/\s+/g, " ").trim();
    if (whole) return { kind: "before", text: whole.length > 54 ? whole.slice(0, 54) + "…" : whole };
    return { kind: "empty", text: "" };
  } catch { return null; }
}

function buildPhotoSheet() {
  if (wrSheet) return wrSheet;
  const wrap = document.createElement("div");
  wrap.className = "wr-sheet-backdrop";
  wrap.hidden = true;
  wrap.innerHTML = `
    <div class="wr-sheet" role="dialog" aria-modal="true" aria-labelledby="wr-sheet-title">
      <div class="wr-sheet-grip" aria-hidden="true"></div>
      <h3 id="wr-sheet-title">Add a photo</h3>
      <p class="wr-sheet-where"></p>
      <button type="button" class="wr-sheet-main">📷 Take or choose a photo</button>
      <div class="wr-sheet-gallery" hidden>
        <div class="wr-sheet-label">Or use a photo already in this post</div>
        <div class="wr-sheet-thumbs"></div>
      </div>
      <div class="wr-sheet-row">
        <button type="button" class="wr-sheet-more">Caption, size and position…</button>
        <button type="button" class="wr-sheet-cancel">Cancel</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);

  wrSheetFile = document.createElement("input");
  wrSheetFile.type = "file";
  wrSheetFile.accept = "image/*";
  wrSheetFile.hidden = true;
  document.body.appendChild(wrSheetFile);

  wrap.addEventListener("click", e => { if (e.target === wrap) closePhotoSheet(); });
  wrap.querySelector(".wr-sheet-cancel").addEventListener("click", closePhotoSheet);
  wrap.querySelector(".wr-sheet-more").addEventListener("click", () => {
    closePhotoSheet();
    openInlinePhotoModal({ preferCursor: true });
  });
  wrap.querySelector(".wr-sheet-main").addEventListener("click", () => {
    saveDraft(true); // phones can reload the page while the camera is open
    wrSheetFile.click();
  });
  wrSheetFile.addEventListener("change", async () => {
    const file = wrSheetFile.files && wrSheetFile.files[0];
    wrSheetFile.value = "";
    closePhotoSheet();
    if (!file) return;
    if (wrSheetMode === "quote") await addPhotoQuoteFile(file);
    else await addPhotoFileAtCursor(file);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && wrSheet && !wrSheet.hidden) closePhotoSheet();
  });
  wrSheet = wrap;
  return wrap;
}

function openPhotoSheet(mode) {
  if (!richEditor) return;
  saveEditorSelection();
  wrSheetMode = mode === "quote" ? "quote" : "photo";
  const sheet = buildPhotoSheet();
  sheet.querySelector("#wr-sheet-title").textContent = wrSheetMode === "quote" ? "Add a photo with a quote" : "Add a photo";
  sheet.querySelector(".wr-sheet-more").hidden = wrSheetMode === "quote";
  const where = sheet.querySelector(".wr-sheet-where");
  const spot = cursorSpotText();
  if (spot && spot.kind === "after") {
    where.innerHTML = `It goes right after: <q>${esc(spot.text)}</q>`;
  } else if (spot && spot.kind === "before") {
    where.innerHTML = `It goes right before: <q>${esc(spot.text)}</q>`;
  } else if (spot) {
    where.textContent = "It goes on the empty line where your cursor is.";
  } else {
    where.innerHTML = `It goes at the end of the story. <span>To pick the spot, close this, tap in your text, then tap ＋ Add again.</span>`;
  }

  const gal = sheet.querySelector(".wr-sheet-gallery");
  const thumbs = sheet.querySelector(".wr-sheet-thumbs");
  const imgs = uploadedImages.filter(i => i && i.url);
  gal.hidden = imgs.length === 0;
  thumbs.innerHTML = imgs.map((im, i) =>
    `<button type="button" class="wr-thumb" data-i="${i}" aria-label="Use photo ${i + 1}"><img src="${esc(im.url)}" alt="" loading="lazy" /></button>`
  ).join("");
  thumbs.querySelectorAll(".wr-thumb").forEach(b => {
    b.addEventListener("click", () => {
      const im = imgs[parseInt(b.dataset.i, 10)];
      closePhotoSheet();
      if (!im) return;
      if (wrSheetMode === "quote") insertPhotoQuote(im.url);
      else placePhotoAtCursor(im.url, im.caption || "", im.credit || "");
    });
  });

  sheet.hidden = false;
  document.body.classList.add("wr-sheet-open");
  requestAnimationFrame(() => sheet.classList.add("is-open"));
}

function closePhotoSheet() {
  if (!wrSheet) return;
  wrSheet.classList.remove("is-open");
  wrSheet.hidden = true;
  document.body.classList.remove("wr-sheet-open");
}

function placePhotoAtCursor(url, caption = "", credit = "") {
  insertInlinePhotoIntoBody(url, caption, credit, "center");
  const figs = richEditor ? richEditor.querySelectorAll("figure.article-inline-image") : [];
  let fig = null;
  figs.forEach(f => { const im = f.querySelector("img"); if (im && im.getAttribute("src") === url) fig = f; });
  if (fig) {
    fig.classList.add("wr-just-added");
    setTimeout(() => fig.classList.remove("wr-just-added"), 1600);
    try { fig.scrollIntoView({ behavior: "smooth", block: "center" }); } catch {}
  }
  showUploadStatus("✓ Photo added. Write a caption and credit right under it.", "success");
  return fig;
}

async function addPhotoFileAtCursor(file) {
  if (!richEditor) return;
  // Show the photo at the cursor straight away while it uploads
  const tempId = "up-" + Date.now();
  let previewUrl = "";
  try { previewUrl = URL.createObjectURL(file); } catch {}
  const tmp = document.createElement("div");
  tmp.innerHTML = buildInlineFigureHTML(previewUrl || "data:,", "", "", "center").trim();
  const fig = tmp.querySelector("figure");
  if (fig) {
    fig.setAttribute("data-uploading", tempId);
    fig.insertAdjacentHTML("beforeend", `<div class="wr-upload-badge">Uploading…</div>`);
  }
  insertHTMLAtCursor(tmp.innerHTML, true);
  const live = richEditor.querySelector(`figure[data-uploading="${tempId}"]`);
  if (live) { try { live.scrollIntoView({ behavior: "smooth", block: "center" }); } catch {} }
  showUploadStatus("↑ Uploading photo…", "loading");
  try {
    const url = await uploadSingleInlineFile(file);
    if (!url) throw new Error("Upload failed");
    const target = richEditor.querySelector(`figure[data-uploading="${tempId}"]`);
    if (target) {
      const im = target.querySelector("img");
      if (im) im.setAttribute("src", url);
      target.removeAttribute("data-uploading");
      const badge = target.querySelector(".wr-upload-badge");
      if (badge) badge.remove();
      target.classList.add("wr-just-added");
      setTimeout(() => target.classList.remove("wr-just-added"), 1600);
    } else {
      placePhotoAtCursor(url);
    }
    syncHidden();
    saveDraft();
    showUploadStatus("✓ Photo added. Write a caption and credit right under it.", "success");
  } catch (err) {
    const target = richEditor.querySelector(`figure[data-uploading="${tempId}"]`);
    if (target) target.remove();
    syncHidden();
    saveDraft();
    showUploadStatus("✗ " + (err.message || "Photo upload failed. Please try again."), "error");
  } finally {
    if (previewUrl) setTimeout(() => { try { URL.revokeObjectURL(previewUrl); } catch {} }, 4000);
  }
}

function buildPhotoQuoteHTML(url) {
  return `<figure class="photo-quote"><img src="${esc(url)}" alt="" /><blockquote><p><span data-wr-fill>Type the quote here</span></p><cite>Name, place</cite></blockquote></figure><p><br></p>`;
}

function insertPhotoQuote(url) {
  if (!richEditor || !url) return;
  insertHTMLAtCursor(buildPhotoQuoteHTML(url), true);
  decorateInlineFigures();
  selectFillText();
  syncHidden();
  saveDraft();
  showUploadStatus("✓ Photo with quote added. Type the quote, then the name.", "success");
}

async function addPhotoQuoteFile(file) {
  if (!richEditor || !file) return;
  const keep = savedRange ? savedRange.cloneRange() : null;
  showUploadStatus("↑ Uploading photo…", "loading");
  try {
    const url = await uploadSingleInlineFile(file);
    if (!url) throw new Error("Upload failed");
    if (keep) savedRange = keep;
    insertPhotoQuote(url);
  } catch (err) {
    showUploadStatus("✗ " + (err.message || "Photo upload failed. Please try again."), "error");
  }
}

// Gallery block: several photos side by side, right where the cursor is
let wrGalleryFile = null;
function openGalleryPicker() {
  if (!richEditor) return;
  saveEditorSelection();
  if (!wrGalleryFile) {
    wrGalleryFile = document.createElement("input");
    wrGalleryFile.type = "file";
    wrGalleryFile.accept = "image/*";
    wrGalleryFile.multiple = true;
    wrGalleryFile.hidden = true;
    document.body.appendChild(wrGalleryFile);
    wrGalleryFile.addEventListener("change", async () => {
      const files = Array.from(wrGalleryFile.files || []).slice(0, 12);
      wrGalleryFile.value = "";
      if (files.length) await addGalleryFiles(files);
    });
  }
  saveDraft(true);
  wrGalleryFile.click();
}

async function addGalleryFiles(files) {
  const tempId = "gal-" + Date.now();
  const previews = files.map(f => { try { return URL.createObjectURL(f); } catch { return ""; } });
  const n = Math.min(files.length, 4);
  insertHTMLAtCursor(`<figure class="photo-grid cols-${n}" contenteditable="false" data-uploading="${tempId}">${previews.map(u => `<img src="${esc(u || "data:,")}" alt="" />`).join("")}<figcaption contenteditable="true"></figcaption><div class="wr-upload-badge">Uploading ${files.length} photo${files.length > 1 ? "s" : ""}…</div></figure>`, true);
  showUploadStatus(`↑ Uploading ${files.length} photo${files.length > 1 ? "s" : ""}…`, "loading");
  const urls = [];
  for (const f of files) {
    try { const u = await uploadSingleInlineFile(f); if (u) urls.push(u); } catch {}
  }
  const fig = richEditor.querySelector(`figure[data-uploading="${tempId}"]`);
  previews.forEach(u => { if (u) setTimeout(() => { try { URL.revokeObjectURL(u); } catch {} }, 4000); });
  if (!fig) return;
  if (!urls.length) {
    fig.remove(); syncHidden(); saveDraft();
    showUploadStatus("✗ The photos did not upload. Please try again.", "error");
    return;
  }
  fig.className = `photo-grid cols-${Math.min(urls.length, 4)}`;
  fig.removeAttribute("data-uploading");
  fig.querySelectorAll("img").forEach(im => im.remove());
  const cap = fig.querySelector("figcaption");
  urls.forEach(u => {
    const im = document.createElement("img");
    im.src = u; im.alt = "";
    fig.insertBefore(im, cap);
  });
  const badge = fig.querySelector(".wr-upload-badge"); if (badge) badge.remove();
  if (cap) cap.setAttribute("data-placeholder", "Add a caption (optional)");
  decorateInlineFigures();
  syncHidden(); saveDraft();
  showUploadStatus(`✓ Gallery added with ${urls.length} photo${urls.length > 1 ? "s" : ""}.`, "success");
  try { fig.scrollIntoView({ behavior: "smooth", block: "center" }); } catch {}
}

// A small Remove button on gallery and photo-with-quote blocks
function decorateExtraBlocks() {
  if (!richEditor) return;
  richEditor.querySelectorAll("figure.photo-grid, figure.photo-quote").forEach(fig => {
    if (fig.hasAttribute("data-uploading") || fig.querySelector(".inline-fig-controls:not(.wx-figmeta)")) return;
    const bar = document.createElement("div");
    bar.className = "inline-fig-controls wr-block-controls";
    bar.setAttribute("contenteditable", "false");
    bar.innerHTML = `<button type="button" class="ifc-btn ifc-remove-block" title="Remove this block">✕ Remove</button>`;
    bar.querySelector("button").addEventListener("click", e => {
      e.preventDefault();
      if (!confirm("Remove this block from your story?")) return;
      fig.remove(); syncHidden(); saveDraft();
    });
    fig.insertBefore(bar, fig.firstChild);
  });
}

// One simple "＋ Add" menu for everything that goes inside the story
let wrAddSheet = null;
const WR_ICON = {
  image: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-8 8"/></svg>',
  gallery: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1.8"/><rect x="13" y="3" width="8" height="8" rx="1.8"/><rect x="3" y="13" width="8" height="8" rx="1.8"/><rect x="13" y="13" width="8" height="8" rx="1.8"/></svg>',
  photoQuote: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="9" height="14" rx="2"/><path d="M15 9h6M15 13h6M15 17h4"/></svg>',
  quote: '<svg viewBox="0 0 24 24"><path d="M9 7H5.5A1.5 1.5 0 0 0 4 8.5V12h5V7zM9 12c0 3-1.5 4.5-4 5M20 7h-3.5A1.5 1.5 0 0 0 15 8.5V12h5V7zM20 12c0 3-1.5 4.5-4 5"/></svg>',
  bigQuote: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 18h16M8 10h8M8 14h8"/></svg>',
  witness: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg>',
  heading: '<svg viewBox="0 0 24 24"><path d="M6 5v14M18 5v14M6 12h12"/></svg>',
  list: '<svg viewBox="0 0 24 24"><circle cx="5" cy="7" r="1.2"/><circle cx="5" cy="12" r="1.2"/><circle cx="5" cy="17" r="1.2"/><path d="M9 7h11M9 12h11M9 17h11"/></svg>',
  divider: '<svg viewBox="0 0 24 24"><path d="M3 12h18M7 7h10M7 17h10" stroke-dasharray="0"/></svg>'
};
const WR_ADD_GROUPS = [
  { title: "Photos", items: [
    { cmd: "insertInlinePhoto", icon: "image", name: "Image", hint: "One photo with a caption" },
    { cmd: "gallery", icon: "gallery", name: "Gallery", hint: "Several photos side by side" },
    { cmd: "photoQuote", icon: "photoQuote", name: "Photo with quote", hint: "A person's photo beside their words" }
  ]},
  { title: "Quotes", items: [
    { cmd: "storyQuote", icon: "quote", name: "Quote", hint: "Someone's words, with their name" },
    { cmd: "pullquote", icon: "bigQuote", name: "Big quote", hint: "One strong line, shown large" },
    { cmd: "testimony", icon: "witness", name: "Eyewitness account", hint: "A first-hand report in a box" }
  ]},
  { title: "Text", items: [
    { cmd: "h2", icon: "heading", name: "Heading", hint: "Starts a new part of the story" },
    { cmd: "ul", icon: "list", name: "List", hint: "Points with bullets" },
    { cmd: "hr", icon: "divider", name: "Divider", hint: "A line between parts" }
  ]}
];

function buildAddSheet() {
  if (wrAddSheet) return wrAddSheet;
  const wrap = document.createElement("div");
  wrap.className = "wr-sheet-backdrop wr-add-backdrop";
  wrap.hidden = true;
  wrap.innerHTML = `
    <div class="wr-sheet wr-add-sheet" role="dialog" aria-modal="true" aria-labelledby="wr-add-title">
      <div class="wr-sheet-grip" aria-hidden="true"></div>
      <h3 id="wr-add-title">Add a block</h3>
      <p class="wr-sheet-where">It goes where your cursor is.</p>
      ${WR_ADD_GROUPS.map(g => `<div class="wr-add-group"><div class="wr-add-group-title">${g.title}</div><div class="wr-add-grid">
        ${g.items.map(it => `<button type="button" class="wr-add-item" data-add="${it.cmd}"><span class="wr-add-icon" aria-hidden="true">${WR_ICON[it.icon]}</span><span class="wr-add-text"><strong>${it.name}</strong><small>${it.hint}</small></span></button>`).join("")}
      </div></div>`).join("")}
      <div class="wr-sheet-row"><button type="button" class="wr-sheet-cancel">Cancel</button></div>
    </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener("click", e => { if (e.target === wrap) closeAddSheet(); });
  wrap.querySelector(".wr-sheet-cancel").addEventListener("click", closeAddSheet);
  wrap.querySelectorAll(".wr-add-item").forEach(b => {
    b.addEventListener("click", () => {
      const cmd = b.dataset.add;
      const keep = savedRange ? savedRange.cloneRange() : null;
      closeAddSheet();
      if (keep) {
        savedRange = keep;
        wrRestoreRange = keep.cloneRange();
        try { const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(keep.cloneRange()); } catch {}
      }
      execFormat(cmd);
    });
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && wrAddSheet && !wrAddSheet.hidden) closeAddSheet();
  });
  wrAddSheet = wrap;
  return wrap;
}

function openAddSheet() {
  if (!richEditor) return;
  saveEditorSelection();
  const sheet = buildAddSheet();
  const where = sheet.querySelector(".wr-sheet-where");
  const spot = cursorSpotText();
  if (spot && spot.kind === "after") where.innerHTML = `It goes right after: <q>${esc(spot.text)}</q>`;
  else if (spot && spot.kind === "before") where.innerHTML = `It goes right before: <q>${esc(spot.text)}</q>`;
  else if (spot) where.textContent = "It goes on the empty line where your cursor is.";
  else where.textContent = "It goes at the end of the story. To pick another spot, tap in your text first.";
  sheet.hidden = false;
  document.body.classList.add("wr-sheet-open");
  requestAnimationFrame(() => sheet.classList.add("is-open"));
}

function closeAddSheet() {
  if (!wrAddSheet) return;
  wrAddSheet.classList.remove("is-open");
  wrAddSheet.hidden = true;
  document.body.classList.remove("wr-sheet-open");
}

(function wireAddButton() {
  const btn = document.getElementById("wr-add-btn");
  if (!btn) return;
  btn.addEventListener("pointerdown", e => { saveEditorSelection(); if (e.pointerType !== "touch") e.preventDefault(); });
  btn.addEventListener("click", e => { e.preventDefault(); openAddSheet(); });
})();

// While typing on a phone the keyboard leaves little room, so the sticky
// Publish bar and the Photo button step aside and never cover your words.
(function keepTypingVisible() {
  const isPhone = () => document.documentElement.classList.contains("wr-phone") ||
    (window.matchMedia && window.matchMedia("(max-width: 768px)").matches);
  const isTypingField = el => el && (el.isContentEditable ||
    (el.tagName === "TEXTAREA") ||
    (el.tagName === "INPUT" && !/^(checkbox|radio|file|button|submit|range|color)$/i.test(el.type || "")));
  document.addEventListener("focusin", e => {
    if (isPhone() && isTypingField(e.target) && !e.target.closest(".wr-sheet, .ipm-dialog, .login-card")) {
      document.body.classList.add("wr-typing");
    }
  });
  document.addEventListener("focusout", () => {
    setTimeout(() => {
      if (!isTypingField(document.activeElement)) document.body.classList.remove("wr-typing");
    }, 120);
  });
})();

// Floating photo button for phones: always within thumb reach while writing
(function addPhotoFab() {
  if (!richEditor) return;
  const fab = document.createElement("button");
  fab.type = "button";
  fab.className = "wr-photo-fab";
  fab.setAttribute("aria-label", "Add a photo, quote or heading where your cursor is");
  fab.innerHTML = `<span aria-hidden="true">＋</span><span class="wr-photo-fab-text">Add</span>`;
  fab.addEventListener("pointerdown", e => { saveEditorSelection(); if (e.pointerType !== "touch") e.preventDefault(); });
  fab.addEventListener("click", e => { e.preventDefault(); openAddSheet(); });
  document.body.appendChild(fab);
  try { document.body.dataset.wrPanel = currentPanel; } catch {}
  // Only show it while the story box is on screen, so it never covers Clear Form or other buttons
  try {
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => document.body.classList.toggle("wr-editor-away", !en.isIntersecting));
    });
    io.observe(richEditor);
  } catch {}
})();

// Handle URL parameter edit (?edit=post-id) cleanly without racing auth
function initWriter() {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const editId = urlParams.get("edit");
    if (editId && !pendingEditId) {
      pendingEditId = editId;
    }
    if (pendingEditId && dashboard && !dashboard.hidden) {
      const idToLoad = pendingEditId;
      pendingEditId = null;
      loadPostForEdit(idToLoad);
    }
  } catch {}
}

if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", initWriter);
} else {
  initWriter();
}

// ─── Wix-style writing studio ─────────────────────────────
// A clean page to write on: a slim top bar with Publish, a big title,
// a "+" on every empty line, a format bubble and a phone format dock,
// and all post settings tucked into one side panel.
(function wixStudio() {
  const panel = document.getElementById("panel-new-post");
  if (!panel || !postForm || !richEditor) return;
  document.documentElement.classList.add("wx-on");

  const SVG = {
    menu: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>',
    pen: '<svg viewBox="0 0 24 24"><path d="M15 4.5l4.5 4.5L9 19.5H4.5V15z"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    image: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-8 8"/></svg>',
    bold: '<svg viewBox="0 0 24 24"><path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/></svg>',
    italic: '<svg viewBox="0 0 24 24"><path d="M14 5h5M5 19h5M15 5l-6 14"/></svg>',
    heading: '<svg viewBox="0 0 24 24"><path d="M6 5v14M16 5v14M6 12h10"/></svg>',
    list: '<svg viewBox="0 0 24 24"><circle cx="5" cy="7" r="1.1"/><circle cx="5" cy="12" r="1.1"/><circle cx="5" cy="17" r="1.1"/><path d="M9 7h11M9 12h11M9 17h11"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
    undo: '<svg viewBox="0 0 24 24"><path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2"/></svg>',
    done: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
  };
  const $ = id => document.getElementById(id);
  const isPhone = () => document.documentElement.classList.contains("wr-phone") ||
    (window.matchMedia && window.matchMedia("(max-width: 768px), (hover: none) and (pointer: coarse)").matches);

  // 1. Top bar
  const bar = document.createElement("div");
  bar.className = "wx-bar";
  bar.innerHTML = `
    <button type="button" class="wx-ico wx-menu" aria-label="Open menu">${SVG.menu}</button>
    <button type="button" class="wx-back" aria-label="Back to all posts">${SVG.back}<span>Posts</span></button>
    <div class="wx-status" aria-live="polite"><span class="wx-dot" aria-hidden="true"></span><span class="wx-status-text">Draft</span></div>
    <div class="wx-actions">
      <button type="button" class="wx-ico wx-add-top" aria-label="Add a photo, quote or other block">${SVG.plus}</button>
      <button type="button" class="wx-ico wx-settings" aria-label="Post settings: photos, section, topics">${SVG.gear}</button>
      <button type="button" class="wx-ico wx-preview" aria-label="Preview">${SVG.eye}</button>
      <button type="button" class="wx-publish"><span class="wx-publish-text">Publish</span></button>
    </div>`;
  panel.insertBefore(bar, panel.firstChild);

  bar.querySelector(".wx-menu").addEventListener("click", () => { const b = $("mobile-sidebar-btn"); if (b) b.click(); });
  bar.querySelector(".wx-back").addEventListener("click", () => { const b = $("top-back-posts-btn"); if (b) b.click(); });
  const addTop = bar.querySelector(".wx-add-top");
  addTop.addEventListener("pointerdown", e => { saveEditorSelection(); if (e.pointerType !== "touch") e.preventDefault(); });
  addTop.addEventListener("click", e => { e.preventDefault(); if (isEditorPreview) return; openAddSheet(); });
  const prevBtn = bar.querySelector(".wx-preview");
  prevBtn.addEventListener("click", () => {
    if (isEditorPreview) { if (previewClose) previewClose.click(); }
    else if (previewBtn) previewBtn.click();
    syncPreviewState();
  });
  function syncPreviewState() {
    document.body.classList.toggle("wx-previewing", !!isEditorPreview);
    prevBtn.innerHTML = isEditorPreview ? SVG.pen : SVG.eye;
    prevBtn.setAttribute("aria-label", isEditorPreview ? "Back to writing" : "Preview");
    prevBtn.classList.toggle("is-on", !!isEditorPreview);
    hidePlus();
  }
  if (previewClose) previewClose.addEventListener("click", () => setTimeout(syncPreviewState, 0));
  if (previewBtn) previewBtn.addEventListener("click", () => setTimeout(syncPreviewState, 0));

  const pubBtn = bar.querySelector(".wx-publish");
  const pubText = bar.querySelector(".wx-publish-text");
  pubBtn.addEventListener("click", () => { if (publishBtn && !publishBtn.disabled) publishBtn.click(); });
  function syncPublish() {
    const busy = (publishSpinner && !publishSpinner.hidden) || (publishBtn && publishBtn.disabled);
    const t = publishBtnText ? publishBtnText.textContent : "";
    pubText.textContent = busy ? "Saving…" : (/update/i.test(t) ? "Update" : "Publish");
    pubBtn.disabled = !!busy;
  }
  [publishBtnText, publishSpinner, publishBtn].forEach(el => {
    if (el) new MutationObserver(syncPublish).observe(el, { childList: true, characterData: true, subtree: true, attributes: true });
  });
  syncPublish();

  const statusText = bar.querySelector(".wx-status-text");
  const saveEl = $("editor-save-status"), countEl = $("editor-word-count");
  function syncStatus() {
    const words = countEl ? (countEl.textContent.match(/^\s*([\d,]+)\s*word/i) || [])[1] : "";
    let s = saveEl ? saveEl.textContent.replace(/draft\s*/i, "").trim() : "";
    if (/auto-?saved|^saved/i.test(s) || !s) s = "Saved";
    statusText.textContent = (words ? words + " words · " : "") + s;
  }
  [saveEl, countEl].forEach(el => { if (el) new MutationObserver(syncStatus).observe(el, { childList: true, characterData: true, subtree: true }); });
  syncStatus();

  // 2. The writing page
  const titleIn = $("f-title"), sumIn = $("f-summary");
  const titleGroup = titleIn && titleIn.closest(".field-group");
  const sumGroup = sumIn && sumIn.closest(".field-group");
  const storyGroup = richEditor.closest(".field-group");
  if (titleGroup) titleGroup.classList.add("wx-title-group");
  if (sumGroup) sumGroup.classList.add("wx-sum-group");
  if (storyGroup) storyGroup.classList.add("wx-story-group");
  postForm.classList.add("wx-canvas");
  if (titleIn) titleIn.placeholder = "Add a title";
  if (sumIn) sumIn.placeholder = "Add a short summary. It shows on the newsroom card.";
  richEditor.setAttribute("data-placeholder", "Start writing your story… Tap + on an empty line to add a photo, gallery or quote.");
  const grow = el => { if (!el) return; el.style.height = "auto"; el.style.height = Math.max(el.scrollHeight, 30) + "px"; };
  if (sumIn) {
    sumIn.rows = 1;
    sumIn.addEventListener("input", () => grow(sumIn));
    setTimeout(() => grow(sumIn), 300);
  }

  // Cover photo strip above the title
  const cover = document.createElement("div");
  cover.className = "wx-cover";
  cover.innerHTML = `
    <button type="button" class="wx-cover-empty">${SVG.image}<span>Add a cover photo</span></button>
    <div class="wx-cover-full" hidden><img alt="Cover photo"><button type="button" class="wx-cover-change">Change photos</button></div>
    <div class="wx-cover-status" hidden></div>`;
  const firstGroup = titleGroup || postForm.firstElementChild;
  postForm.insertBefore(cover, firstGroup);
  const fileIn = $("f-image-file"), coverVal = $("f-image");
  cover.querySelector(".wx-cover-empty").addEventListener("click", () => { if (fileIn) fileIn.click(); });
  cover.querySelector(".wx-cover-change").addEventListener("click", () => openDrawer("photos"));
  let lastCover = null, lastStatus = null;
  function syncCover() {
    const url = coverVal ? (coverVal.value || "").trim() : "";
    if (url !== lastCover) {
      lastCover = url;
      cover.querySelector(".wx-cover-empty").hidden = !!url;
      const full = cover.querySelector(".wx-cover-full");
      full.hidden = !url;
      if (url) full.querySelector("img").src = url;
    }
    const st = $("upload-status");
    const msg = st && !st.hidden ? st.textContent.trim() : "";
    if (msg !== lastStatus) {
      lastStatus = msg;
      const box = cover.querySelector(".wx-cover-status");
      box.hidden = !msg; box.textContent = msg;
    }
  }
  setInterval(syncCover, 900);
  syncCover();

  // 3. Settings panel: photos, section, writer, topics and Google settings
  const back = document.createElement("div");
  back.className = "wx-drawer-back"; back.hidden = true;
  const drawer = document.createElement("aside");
  drawer.className = "wx-drawer";
  drawer.setAttribute("aria-label", "Post settings");
  drawer.innerHTML = `
    <div class="wx-drawer-head"><h3>Post settings</h3><button type="button" class="wx-ico wx-drawer-close" aria-label="Close">${SVG.close}</button></div>
    <div class="wx-drawer-body"></div>
    <div class="wx-drawer-foot"><button type="button" class="wx-done">${SVG.done}<span>Done</span></button></div>`;
  postForm.appendChild(back);
  postForm.appendChild(drawer);
  const body = drawer.querySelector(".wx-drawer-body");
  const section = (key, title, nodes) => {
    const s = document.createElement("section");
    s.className = "wx-sec"; s.dataset.sec = key;
    s.innerHTML = `<h4>${title}</h4>`;
    nodes.filter(Boolean).forEach(n => s.appendChild(n));
    body.appendChild(s);
  };
  const photosGroup = $("upload-dropzone") && $("upload-dropzone").closest(".field-group");
  const catEl = $("f-category");
  const catRow = catEl && (catEl.closest(".field-row") || catEl.closest(".field-group"));
  const tagsGroup = $("f-tags") && $("f-tags").closest("div");
  const adv = postForm.querySelector("details.wr-advanced");
  section("photos", "Cover and photos", [photosGroup]);
  section("details", "Section and writer", [catRow]);
  section("topics", "Topics", [tagsGroup]);
  section("google", "Google", [adv]);
  const tools = document.createElement("div");
  tools.className = "wx-sec-tools";
  const sync = $("sync-cloud-now-btn"), clear = $("draft-clear");
  if (sync) { sync.textContent = "Save draft to cloud"; tools.appendChild(sync); }
  if (clear) { clear.textContent = "Clear and start over"; tools.appendChild(clear); }
  section("more", "Draft", [tools]);

  function openDrawer(key) {
    back.hidden = false; drawer.classList.add("is-open");
    document.body.classList.add("wx-drawer-open");
    if (key) { const s = body.querySelector(`[data-sec="${key}"]`); if (s) s.scrollIntoView({ block: "start" }); }
  }
  function closeDrawer() {
    drawer.classList.remove("is-open"); back.hidden = true;
    document.body.classList.remove("wx-drawer-open");
  }
  bar.querySelector(".wx-settings").addEventListener("click", () => drawer.classList.contains("is-open") ? closeDrawer() : openDrawer());
  back.addEventListener("click", closeDrawer);
  drawer.querySelector(".wx-drawer-close").addEventListener("click", closeDrawer);
  drawer.querySelector(".wx-done").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && drawer.classList.contains("is-open")) closeDrawer(); });
  // If publishing finds a missing field inside the panel, show it
  postForm.addEventListener("invalid", e => { if (drawer.contains(e.target)) openDrawer(); }, true);

  // 4. The "+" on empty lines, like Wix
  const plus = document.createElement("button");
  plus.type = "button";
  plus.className = "wx-plus";
  plus.setAttribute("aria-label", "Add a photo, gallery, quote or other block here");
  plus.innerHTML = SVG.plus;
  plus.hidden = true;
  if (storyGroup) storyGroup.appendChild(plus);
  plus.addEventListener("pointerdown", e => { saveEditorSelection(); if (e.pointerType !== "touch") e.preventDefault(); });
  plus.addEventListener("click", e => { e.preventDefault(); openAddSheet(); });

  function caretBlock() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    let n = sel.getRangeAt(0).startContainer;
    if (!richEditor.contains(n)) return null;
    if (n === richEditor) return richEditor.childNodes[sel.getRangeAt(0).startOffset] || richEditor;
    while (n && n.parentNode !== richEditor) n = n.parentNode;
    return n;
  }
  const isEmptyBlock = b => b && (b === richEditor
    ? !richEditor.textContent.trim() && !richEditor.querySelector("img,figure,hr")
    : b.nodeType === 1 && /^(P|DIV|H2|H3)$/.test(b.tagName) && !b.textContent.trim() && !b.querySelector("img,figure,hr"));
  function hidePlus() { plus.hidden = true; }
  function placePlus() {
    if (isEditorPreview || !storyGroup) return hidePlus();
    const b = caretBlock();
    if (!isEmptyBlock(b)) return hidePlus();
    const gr = storyGroup.getBoundingClientRect();
    const br = (b === richEditor ? richEditor : b).getBoundingClientRect();
    const lineH = b === richEditor ? 32 : Math.max(br.height, 28);
    const top = (b === richEditor ? br.top + parseFloat(getComputedStyle(richEditor).paddingTop || 0) : br.top) - gr.top + lineH / 2;
    plus.style.top = Math.round(top) + "px";
    plus.hidden = false;
  }
  ["keyup", "click", "input", "focus"].forEach(ev => richEditor.addEventListener(ev, () => setTimeout(placePlus, 0)));
  document.addEventListener("selectionchange", () => {
    if (document.activeElement === richEditor) placePlus();
  });
  richEditor.addEventListener("blur", () => setTimeout(() => {
    if (document.activeElement !== plus && !document.body.classList.contains("wr-sheet-open")) hidePlus();
  }, 200));
  window.addEventListener("resize", () => { if (!plus.hidden) placePlus(); });

  // Type "/" on an empty line to open the same menu
  richEditor.addEventListener("input", () => {
    const b = caretBlock();
    if (!b || b === richEditor || b.nodeType !== 1) return;
    if (b.textContent === "/" && !b.querySelector("img,figure")) {
      b.innerHTML = "<br>";
      try {
        const r = document.createRange(); r.setStart(b, 0); r.collapse(true);
        const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      } catch {}
      saveEditorSelection();
      openAddSheet();
    }
  });

  // 5. Formatting: a bubble over selected text (computer) and a dock above the keyboard (phone)
  const FMT = [
    { cmd: "bold", icon: "bold", label: "Bold" },
    { cmd: "italic", icon: "italic", label: "Italic" },
    { cmd: "h2", icon: "heading", label: "Heading" },
    { cmd: "ul", icon: "list", label: "List" },
    { cmd: "link", icon: "link", label: "Link" }
  ];
  const fmtButtons = list => list.map(f => `<button type="button" class="wx-fmt" data-cmd="${f.cmd}" aria-label="${f.label}" title="${f.label}">${SVG[f.icon]}</button>`).join("");
  let fmtRange = null;
  function wireFmt(root) {
    root.querySelectorAll("[data-cmd]").forEach(b => {
      b.addEventListener("pointerdown", e => {
        e.preventDefault();
        const sel = window.getSelection();
        if (sel && sel.rangeCount && richEditor.contains(sel.anchorNode)) fmtRange = sel.getRangeAt(0).cloneRange();
      });
      b.addEventListener("click", e => {
        e.preventDefault();
        const cmd = b.dataset.cmd;
        if (cmd === "add") { if (fmtRange) savedRange = fmtRange.cloneRange(); openAddSheet(); return; }
        if (fmtRange) { wrRestoreRange = fmtRange.cloneRange(); savedRange = fmtRange.cloneRange(); }
        execFormat(cmd);
        syncHidden(); saveDraft();
        setTimeout(placeBubble, 0);
      });
    });
  }

  const bubble = document.createElement("div");
  bubble.className = "wx-bubble"; bubble.hidden = true;
  bubble.setAttribute("role", "toolbar"); bubble.setAttribute("aria-label", "Text style");
  bubble.innerHTML = fmtButtons(FMT);
  document.body.appendChild(bubble);
  wireFmt(bubble);
  function placeBubble() {
    if (isPhone() || isEditorPreview) { bubble.hidden = true; return; }
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed || !richEditor.contains(sel.anchorNode) || !sel.toString().trim()) { bubble.hidden = true; return; }
    const r = sel.getRangeAt(0).getBoundingClientRect();
    if (!r.width && !r.height) { bubble.hidden = true; return; }
    bubble.hidden = false;
    const w = bubble.offsetWidth, h = bubble.offsetHeight;
    let top = r.top - h - 10; if (top < 70) top = r.bottom + 10;
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(10, Math.min(left, window.innerWidth - w - 10));
    bubble.style.top = Math.round(top) + "px"; bubble.style.left = Math.round(left) + "px";
  }
  document.addEventListener("selectionchange", () => setTimeout(placeBubble, 0));
  window.addEventListener("scroll", () => { if (!bubble.hidden) placeBubble(); }, { passive: true });

  const dock = document.createElement("div");
  dock.className = "wx-dock"; dock.hidden = true;
  dock.setAttribute("role", "toolbar"); dock.setAttribute("aria-label", "Story tools");
  dock.innerHTML = `<button type="button" class="wx-fmt wx-fmt-add" data-cmd="add" aria-label="Add a block">${SVG.plus}<span>Add</span></button>` +
    fmtButtons(FMT) + `<button type="button" class="wx-fmt" data-cmd="undo" aria-label="Undo" title="Undo">${SVG.undo}</button>`;
  document.body.appendChild(dock);
  wireFmt(dock);
  const vv = window.visualViewport;
  function placeDock() {
    const show = isPhone() && document.activeElement === richEditor && !isEditorPreview && !document.body.classList.contains("wr-sheet-open");
    dock.hidden = !show;
    if (!show) return;
    const lift = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
    dock.style.transform = `translateY(${-lift}px)`;
  }
  richEditor.addEventListener("focus", () => setTimeout(placeDock, 50));
  richEditor.addEventListener("blur", () => setTimeout(placeDock, 150));
  if (vv) { vv.addEventListener("resize", placeDock); vv.addEventListener("scroll", placeDock); }
  document.addEventListener("selectionchange", () => { if (!dock.hidden || document.activeElement === richEditor) placeDock(); });
})();

// Every photo in the story gets its own caption and credit boxes, right under it
(function wixPhotoDetails() {
  if (!richEditor || !postForm) return;

  // Byline: who wrote it, right under the title
  const authorIn = document.getElementById("f-author");
  const sumGroup = document.getElementById("f-summary") && document.getElementById("f-summary").closest(".field-group");
  if (authorIn && sumGroup) {
    const g = authorIn.closest(".field-group");
    if (g) {
      g.classList.add("wx-byline");
      const lab = g.querySelector("label");
      if (lab) lab.textContent = "By";
      authorIn.placeholder = "Writer's name, e.g. Ro Asma";
      sumGroup.parentNode.insertBefore(g, sumGroup.nextSibling);
    }
  }

  const readCaption = fig => {
    const cap = fig.querySelector(":scope > figcaption");
    if (!cap) return { caption: "", credit: "" };
    const cr = cap.querySelector(".photo-credit");
    const credit = cr ? cr.textContent.trim() : "";
    const clone = cap.cloneNode(true);
    clone.querySelectorAll(".photo-credit").forEach(el => el.remove());
    return { caption: clone.textContent.trim(), credit };
  };
  const writeCaption = (fig, caption, credit) => {
    let cap = fig.querySelector(":scope > figcaption");
    caption = caption.trim(); credit = credit.trim();
    if (!caption && !credit) { if (cap) cap.remove(); }
    else {
      if (!cap) {
        cap = document.createElement("figcaption");
        const meta = fig.querySelector(":scope > .wx-figmeta");
        fig.insertBefore(cap, meta || null);
      }
      cap.removeAttribute("contenteditable");
      cap.textContent = caption;
      if (credit) {
        if (caption) cap.appendChild(document.createTextNode(" "));
        const s = document.createElement("span");
        s.className = "photo-credit"; s.textContent = credit;
        cap.appendChild(s);
      }
    }
    const img = fig.querySelector("img");
    if (img && fig.classList.contains("article-inline-image")) img.setAttribute("alt", caption || "Article photo");
  };

  let saveTimer = null;
  const queueSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { syncHidden(); saveDraft(); }, 350); };

  function addMeta(fig) {
    if (fig.querySelector(":scope > .wx-figmeta") || fig.hasAttribute("data-uploading")) return;
    const { caption, credit } = readCaption(fig);
    const isGrid = fig.classList.contains("photo-grid");
    const meta = document.createElement("div");
    // Shares the controls class so it is never saved into the article
    meta.className = "inline-fig-controls wx-figmeta";
    meta.setAttribute("contenteditable", "false");
    meta.innerHTML = `
      <label class="wx-fm-row wx-fm-cap"><span class="wx-fm-k">Caption</span>
        <textarea rows="1" placeholder="${isGrid ? "What do these photos show?" : "What is happening in this photo? Who, where, when"}"></textarea></label>
      <label class="wx-fm-row wx-fm-cred"><span class="wx-fm-k">Credit</span>
        <input type="text" placeholder="Who took it, e.g. Photo: Ro Harez Khan / RYDA"></label>`;
    const ta = meta.querySelector("textarea"), cr = meta.querySelector("input");
    ta.value = caption; cr.value = credit;
    const grow = () => { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; };
    const onEdit = () => { writeCaption(fig, ta.value.replace(/\s*\n\s*/g, " "), cr.value); grow(); queueSave(); };
    [ta, cr].forEach(el => {
      el.addEventListener("input", e => { e.stopPropagation(); onEdit(); });
      el.addEventListener("keydown", e => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault(); // never publish by pressing Enter here
          if (el === ta) cr.focus();
          else {
            // Enter on the credit line: carry on writing below the photo
            let next = fig.nextElementSibling;
            if (!next || next.tagName !== "P") { next = createEmptyParagraph(); fig.parentNode.insertBefore(next, fig.nextSibling); }
            placeCaretAtStart(next);
          }
        }
      });
      ["keyup", "keypress", "paste", "cut", "beforeinput"].forEach(t => el.addEventListener(t, e => e.stopPropagation()));
    });
    fig.appendChild(meta);
    setTimeout(grow, 0);
  }

  let busy = false;
  function decorateAll() {
    if (busy) return;
    busy = true;
    try {
      richEditor.querySelectorAll("figure.article-inline-image, figure.photo-grid").forEach(addMeta);
    } finally { busy = false; }
  }
  let t = null;
  new MutationObserver(() => { clearTimeout(t); t = setTimeout(decorateAll, 60); })
    .observe(richEditor, { childList: true, subtree: true });
  decorateAll();
})();

})();