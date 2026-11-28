/* רכב שקוף – lookup an Israeli license plate across data.gov.il datasets. */
(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const form = $("#searchForm");
  const input = $("#plateInput");
  const btn = $("#searchBtn");
  const errorEl = $("#searchError");
  const results = $("#results");
  const hero = $("#hero");

  /* ---------------- utilities ---------------- */

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const normKey = (k) => String(k).toLowerCase().replace(/\s+/g, "_");
  const isBlank = (v) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

  const store = {
    get(key, fallback) { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
    set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* storage unavailable */ } },
  };

  function normalizePlate(raw) {
    const digits = String(raw || "").replace(/\D/g, "");
    if (digits.length < 4 || digits.length > 8) return null;
    return String(Number(digits)); // drop leading zeros
  }

  function formatPlate(p) {
    const s = String(p);
    if (s.length === 8) return `${s.slice(0, 3)}-${s.slice(3, 5)}-${s.slice(5)}`;
    if (s.length === 7) return `${s.slice(0, 2)}-${s.slice(2, 5)}-${s.slice(5)}`;
    if (s.length === 6) return `${s.slice(0, 3)}-${s.slice(3)}`;
    if (s.length === 5) return `${s.slice(0, 2)}-${s.slice(2)}`;
    return s;
  }

  const pad2 = (n) => String(n).padStart(2, "0");

  /** Parse the many date shapes used across the datasets into {date, precision}. */
  function parseDate(v) {
    if (isBlank(v)) return null;
    const s = String(v).trim();
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return { d: new Date(+m[1], +m[2] - 1, +m[3]), p: "day" };
    if ((m = s.match(/^(\d{4})-(\d{1,2})$/))) return { d: new Date(+m[1], +m[2] - 1, 1), p: "month" };
    if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return { d: new Date(+m[1], +m[2] - 1, +m[3]), p: "day" };
    if ((m = s.match(/^(\d{4})(\d{2})$/))) return { d: new Date(+m[1], +m[2] - 1, 1), p: "month" };
    if ((m = s.match(/^(\d{4})$/))) return { d: new Date(+m[1], 0, 1), p: "year" };
    return null;
  }

  function fmtDate(v) {
    const r = parseDate(v);
    if (!r) return isBlank(v) ? null : String(v);
    const { d, p } = r;
    if (p === "day") return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
    if (p === "month") return `${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
    return String(d.getFullYear());
  }

  const fmtNum = (n) => Number(n).toLocaleString("he-IL");

  const DATE_KEYS = /(_dt|_date|^taarich|^build_(begin|end))/;
  const NUMBER_KEYS = new Set(["kilometer_test_aharon", "mehir", "mishkal_kolel", "mishkal_azmi", "mishkal_mitan_harama",
    "nefach_manoa", "nefah_manoa", "kosher_grira_im_blamim", "kosher_grira_bli_blamim", "mispar_rechavim_pailim", "mispar_rechavim_le_pailim"]);
  const BOOL_KEYS = new Set([...SAFETY_FEATURES, ...COMFORT_FEATURES]);

  /** Human formatting for a single field value. Returns null for empty values. */
  function fmt(key, v) {
    const k = normKey(key);
    if (isBlank(v)) return null;
    if (k === "moed_aliya_lakvish" || k === "baalut_dt" || DATE_KEYS.test(k)) return fmtDate(v);
    if (k.endsWith("_ind") || BOOL_KEYS.has(key)) {
      if (Number(v) === 1) return "יש";
      if (Number(v) === 0) return "אין";
    }
    if (k === "mehir" && !isNaN(Number(v))) return `₪${fmtNum(v)}`;
    if (NUMBER_KEYS.has(k) && !isNaN(Number(v))) return Number(v) === 0 ? null : fmtNum(v);
    return String(v).trim();
  }

  const labelOf = (key) => FIELD_LABELS[normKey(key)] || key;

  /* ---------------- data access ---------------- */

  async function fetchDataset(resourceId, filters, limit = 100) {
    const params = new URLSearchParams({ resource_id: resourceId, filters: JSON.stringify(filters), limit: String(limit) });
    const url = `${API_BASE}?${params}`;
    let lastErr;
    for (let attempt = 0; attempt < 2; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (!json.success) throw new Error("API error");
        return { records: json.result.records || [], url };
      } catch (e) {
        lastErr = e;
      } finally {
        clearTimeout(timer);
      }
    }
    throw Object.assign(lastErr || new Error("fetch failed"), { url });
  }

  async function lookup(plate) {
    const n = Number(plate);
    const padded = plate.padStart(8, "0");
    const out = {};       // key -> { src, records, url, error }

    const plateJobs = PLATE_SOURCES.map(async (src) => {
      const filters = { [src.plateField]: src.textPlate ? [plate, padded] : n };
      try { out[src.key] = { src, ...(await fetchDataset(src.id, filters)) }; }
      catch (e) { out[src.key] = { src, records: [], error: e, url: e.url }; }
    });
    await Promise.all(plateJobs);

    const primarySrc = PLATE_SOURCES.find((s) => s.role === "primary" && out[s.key].records.length);
    const primary = primarySrc ? out[primarySrc.key].records[0] : null;

    // Model-level joins (spec sheet, new price, model counts)
    const base = { ...(out.registry2?.records[0] || {}), ...(primary || {}) };
    const tozeret = Number(base.tozeret_cd), degem = Number(base.degem_cd), year = Number(base.shnat_yitzur);
    const second = [];
    if (primary && !isBlank(base.degem_cd) && tozeret && degem && year) {
      const filters = { tozeret_cd: tozeret, degem_cd: degem, shnat_yitzur: year };
      if (!isBlank(base.sug_degem)) filters.sug_degem = base.sug_degem;
      for (const src of MODEL_SOURCES) {
        second.push((async () => {
          try { out[src.key] = { src, ...(await fetchDataset(src.id, filters, 5)) }; }
          catch (e) { out[src.key] = { src, records: [], error: e, url: e.url }; }
        })());
      }
    }
    // Recall details
    const recallIds = [...new Set((out.recalls?.records || []).map((r) => r.RECALL_ID).filter(Boolean))];
    if (recallIds.length) {
      second.push((async () => {
        const src = RECALL_DETAILS;
        try { out[src.key] = { src, ...(await fetchDataset(src.id, { RECALL_ID: recallIds }, 100)) }; }
        catch (e) { out[src.key] = { src, records: [], error: e, url: e.url }; }
      })());
    }
    await Promise.all(second);

    const all = Object.values(out);
    return {
      plate,
      out,
      primarySrc,
      primary,
      found: all.some((d) => d.records.length),
      failed: all.filter((d) => d.error).length,
      total: all.length,
    };
  }

  /* ---------------- rendering helpers ---------------- */

  function plateHtml(plate, small) {
    return `<span class="plate${small ? " plate--sm" : ""}" aria-label="מספר רכב ${esc(plate)}">
      <span class="plate__band" aria-hidden="true"><b>IL</b></span>
      <span class="plate__num">${esc(formatPlate(plate))}</span></span>`;
  }

  /** Build a <dl> from [label, value, opts] rows, skipping empty values. */
  function kv(rows) {
    const items = rows
      .filter((r) => r && !isBlank(r[1]))
      .map(([label, value, opt = {}]) => `<dt>${esc(label)}</dt><dd>${opt.ltr ? `<span class="ltr">${esc(value)}</span>` : (opt.html ? value : esc(value))}</dd>`);
    return items.length ? `<dl class="kv">${items.join("")}</dl>` : "";
  }

  function card(title, icon, body, { wide = false, count = "" } = {}) {
    if (!body) return "";
    return `<article class="card${wide ? " card--wide" : ""}">
      <header class="card__head"><span class="card__icon" aria-hidden="true">${icon}</span><h3>${esc(title)}</h3>${count ? `<span class="count">${esc(count)}</span>` : ""}</header>
      <div class="card__body">${body}</div></article>`;
  }

  function scale(value, min, max, colorFn, legendLow, legendHigh) {
    const v = Number(value);
    if (isNaN(v)) return "";
    const n = max - min + 1;
    const cells = Array.from({ length: n }, (_, i) => {
      const val = min + i;
      return `<span class="scale__cell${val === v ? " is-on" : ""}" style="background:${colorFn(i / (n - 1))}" title="${val}"></span>`;
    }).join("");
    return `<div class="scale"><div class="scale__bar" style="grid-template-columns:repeat(${n},1fr)">${cells}</div>
      <div class="scale__legend"><span>${esc(legendLow)}</span><span>${esc(legendHigh)}</span></div></div>`;
  }
  const greenToRed = (t) => `hsl(${Math.round(135 - 135 * t)} 62% 45%)`;
  const redToGreen = (t) => greenToRed(1 - t);

  function daysBetween(a, b) { return Math.round((b - a) / 86400000); }

  /* ---------------- main render ---------------- */

  function render(data) {
    const { plate, out, primarySrc } = data;
    const rec = (key) => out[key]?.records[0] || null;
    const recs = (key) => out[key]?.records || [];

    if (!data.found) {
      if (data.failed === data.total) return renderError();
      results.innerHTML = `<div class="notfound">${plateHtml(plate)}<h2 style="margin-top:16px">לא נמצא מידע על הרכב</h2>
        <p>בדקו שהמספר הוקלד נכון. ייתכן שמדובר ברכב צבאי, משטרתי, דיפלומטי או רכב שטרם נרשם.</p></div>`;
      return;
    }

    // Merge everything into one lookup function: primary record wins.
    const layers = [out[primarySrc?.key]?.records[0], rec("registry2"), rec("history"), rec("model"), rec("import"),
      rec("public"), rec("price"), rec("counts")].filter(Boolean);
    const get = (...keys) => {
      for (const k of keys) for (const l of layers) {
        const hit = Object.keys(l).find((x) => normKey(x) === normKey(k));
        if (hit && !isBlank(l[hit])) return l[hit];
      }
      return null;
    };
    const f = (...keys) => { const k = keys.find((x) => get(x) !== null); return k ? fmt(k, get(k)) : null; };

    const status = primarySrc?.status || null;
    const model = rec("model");
    const recallRows = recs("recalls");
    const recallInfo = new Map(recs("recallInfo").map((r) => [r.RECALL_ID, r]));
    const owners = [...recs("owners")].sort((a, b) => Number(a.baalut_dt) - Number(b.baalut_dt));
    const disabled = rec("disabled");
    const hist = rec("history");

    /* --- callouts --- */
    let callouts = "";
    if (status === "scrapped") callouts += `<div class="callout callout--bad">⛔ <div>הרכב ירד מהכביש ונמצא בסטטוס <b>ביטול סופי</b>${get("bitul_dt") ? ` מתאריך ${esc(fmtDate(get("bitul_dt")))}` : ""}.</div></div>`;
    else if (status === "inactive") callouts += `<div class="callout">⚠️ <div>הרכב מופיע במאגר <b>כלי רכב לא פעילים</b> של משרד התחבורה.</div></div>`;
    if (!primarySrc) callouts += `<div class="callout callout--info">ℹ️ <div>לא נמצאה רשומת רישוי מלאה למספר זה. מוצג המידע החלקי שנמצא במאגרים הנוספים.</div></div>`;
    if (recallRows.length) callouts += `<div class="callout callout--bad">🔧 <div>לרכב ${recallRows.length === 1 ? "ריקול פתוח אחד" : `${recallRows.length} ריקולים פתוחים`} שטרם בוצעו. פרטים בהמשך.</div></div>`;
    if (data.failed) callouts += `<div class="callout callout--info">ℹ️ <div>${data.failed} מתוך ${data.total} מאגרים לא הגיבו, ולכן ייתכן שחלק מהמידע חסר. נסו לרענן בעוד רגע.</div></div>`;

    /* --- summary --- */
    const maker = get("tozar") || get("tozeret_nm") || "";
    const name = get("kinuy_mishari") || get("degem_nm") || "";
    const subtitle = [get("ramat_gimur"), get("shnat_yitzur"), get("tzeva_rechev"), get("sug_delek_nm", "delek_nm")]
      .filter((x) => !isBlank(x)).map((x) => String(x).trim()).join(" · ");

    const badges = [];
    if (status === "active") badges.push(["פעיל", "ok"]);
    if (status === "inactive") badges.push(["לא פעיל", "warn"]);
    if (status === "scrapped") badges.push(["ירד מהכביש", "bad"]);
    const type = get("sug_rechev_nm", "merkav", "kvutzat_sug_rechev");
    if (type) badges.push([String(type).trim(), ""]);
    if (get("baalut")) badges.push([`בעלות: ${String(get("baalut")).trim()}`, "info"]);
    if (rec("import")) badges.push([String(get("sug_yevu") || "יבוא אישי").trim(), "warn"]);
    if (rec("public")) badges.push(["רכב ציבורי", "info"]);
    if (disabled) badges.push(["תג נכה", "info"]);
    if (recallRows.length) badges.push([`${recallRows.length} ריקול פתוח`, "bad"]);
    if (hist && Number(hist.gapam_ind) === 1) badges.push(["הותקן גפ״מ", "warn"]);
    if (hist && Number(hist.shinui_mivne_ind) === 1) badges.push(["שינוי מבנה", "warn"]);
    if (hist && Number(hist.shnui_zeva_ind) === 1) badges.push(["שינוי צבע", "warn"]);
    if (rec("safetyDiscount")) badges.push(["זכאי להנחת מערכות בטיחות", "ok"]);

    /* --- headline stats --- */
    const stats = [];
    const statHtml = (label, value, note = "", cls = "") =>
      `<div class="stat"><div class="stat__label">${esc(label)}</div><div class="stat__value">${esc(value)}</div>${note ? `<div class="stat__note ${cls}">${esc(note)}</div>` : ""}</div>`;
    if (get("shnat_yitzur")) stats.push(statHtml("שנת ייצור", get("shnat_yitzur"), get("moed_aliya_lakvish") ? `על הכביש מ־${fmtDate(get("moed_aliya_lakvish"))}` : ""));
    const km = Number(hist?.kilometer_test_aharon);
    if (km > 0) {
      const start = parseDate(hist.rishum_rishon_dt) || parseDate(get("moed_aliya_lakvish"));
      const end = parseDate(get("mivchan_acharon_dt"));
      let note = "בטסט האחרון";
      if (start && end) {
        const years = daysBetween(start.d, end.d) / 365.25;
        if (years >= 0.5) note = `כ־${fmtNum(Math.round(km / years / 100) * 100)} ק״מ בשנה`;
      }
      stats.push(statHtml("קילומטראז׳", `${fmtNum(km)} ק״מ`, note));
    }
    if (owners.length) stats.push(statHtml("יד", String(owners.length), `${owners.length === 1 ? "בעלות אחת" : `${owners.length} בעלויות`} ברישום`));
    const tokef = parseDate(get("tokef_dt"));
    if (tokef) {
      const left = daysBetween(new Date(new Date().toDateString()), tokef.d);
      const [note, cls] = left < 0 ? [`פג לפני ${fmtNum(-left)} ימים`, "is-bad"] : left <= 30 ? [`נותרו ${left} ימים`, "is-warn"] : [`נותרו ${fmtNum(left)} ימים`, "is-ok"];
      stats.push(statHtml("תוקף רישיון", fmtDate(get("tokef_dt")), note, cls));
    }
    if (get("mehir")) stats.push(statHtml("מחיר מחירון (חדש)", `₪${fmtNum(get("mehir"))}`, get("shem_yevuan") ? String(get("shem_yevuan")).trim() : ""));
    const hp = get("koah_sus");
    if (hp) stats.push(statHtml("כוח סוס", fmtNum(hp), get("nefah_manoa", "nefach_manoa") ? `${fmtNum(get("nefah_manoa", "nefach_manoa"))} סמ״ק` : ""));

    const summary = `<section class="summary">
      <div class="summary__head">${plateHtml(plate)}
        <div class="summary__title"><h2>${esc(`${String(maker).trim()} ${String(name).trim()}`.trim() || "רכב")}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ""}</div>
      </div>
      <div class="badges">${badges.map(([t, c]) => `<span class="badge${c ? ` badge--${c}` : ""}">${esc(t)}</span>`).join("")}</div>
      ${stats.length ? `<div class="stats">${stats.join("")}</div>` : ""}
    </section>`;

    /* --- cards --- */
    const cards = [];

    cards.push(card("רישוי וטסט", "📋", kv([
      ["טסט אחרון", f("mivchan_acharon_dt")],
      ["תוקף רישיון", f("tokef_dt")],
      ["עלייה לכביש", f("moed_aliya_lakvish")],
      ["רישום ראשון", f("rishum_rishon_dt")],
      ["בעלות נוכחית", f("baalut")],
      ["סוג יבוא", f("sug_yevu")],
      ["קבוצת אגרת רישוי", f("kvuzat_agra_cd")],
      ["הוראת רישום", f("horaat_rishum"), { ltr: true }],
      ["ביטול סופי", f("bitul_dt")],
      ["סטטוס ביטול", f("bitul_nm")],
    ])));

    cards.push(card("זיהוי הרכב", "🔎", kv([
      ["תוצר", f("tozeret_nm")],
      ["ארץ ייצור", f("tozeret_eretz_nm")],
      ["כינוי מסחרי", f("kinuy_mishari")],
      ["שם דגם (יצרן)", f("degem_nm"), { ltr: true }],
      ["רמת גימור", f("ramat_gimur"), { ltr: true }],
      ["מספר שלדה (VIN)", f("misgeret", "shilda", "mispar_shilda"), { ltr: true }],
      ["דגם מנוע", f("degem_manoa"), { ltr: true }],
      ["מספר מנוע", f("mispar_manoa"), { ltr: true }],
      ["יצרן מנוע", f("tozar_manoa")],
      ["צבע", f("tzeva_rechev")],
      ["סוג רכב", f("sug_rechev_nm")],
      ["קטגוריה אירופית", f("sug_rechev_EU_cd", "tkina_EU"), { ltr: true }],
      ["קוד תוצר / דגם", get("tozeret_cd") ? `${Number(get("tozeret_cd"))} / ${isBlank(get("degem_cd")) ? "—" : Number(get("degem_cd"))}` : null, { ltr: true }],
    ])));

    const comfort = model ? COMFORT_FEATURES.filter((k) => !isBlank(model[k])) : [];
    cards.push(card("מפרט טכני", "⚙️", kv([
      ["מרכב", f("merkav")],
      ["נפח מנוע", get("nefah_manoa", "nefach_manoa") ? `${fmtNum(get("nefah_manoa", "nefach_manoa"))} סמ״ק` : null],
      ["כוח סוס", f("koah_sus")],
      ["סוג דלק", f("delek_nm", "sug_delek_nm")],
      ["טכנולוגיית הנעה", f("technologiat_hanaa_nm")],
      ["הנעה", f("hanaa_nm"), { ltr: true }],
      ["תיבת הילוכים", model && !isBlank(model.automatic_ind) ? (Number(model.automatic_ind) === 1 ? "אוטומטית" : "ידנית") : null],
      ["דלתות", f("mispar_dlatot")],
      ["מושבים", f("mispar_moshavim", "mispar_mekomot")],
      ["משקל כולל", get("mishkal_kolel") > 0 ? `${fmtNum(get("mishkal_kolel"))} ק״ג` : null],
      ["משקל עצמי", get("mishkal_azmi") > 0 ? `${fmtNum(get("mishkal_azmi"))} ק״ג` : null],
      ["כושר גרירה עם בלמים", get("kosher_grira_im_blamim") > 0 ? `${fmtNum(get("kosher_grira_im_blamim"))} ק״ג` : null],
      ["כושר גרירה בלי בלמים", get("kosher_grira_bli_blamim") > 0 ? `${fmtNum(get("kosher_grira_bli_blamim"))} ק״ג` : null],
      ["סרנים", f("sranim")],
    ]) + (comfort.length ? `<div class="subhead">נוחות</div><ul class="checks">${comfort.map((k) => `<li class="${Number(model[k]) === 1 ? "" : "no"}">${esc(labelOf(k))}</li>`).join("")}</ul>` : "")));

    // Safety
    if (model || get("ramat_eivzur_betihuty") !== null) {
      const feats = model ? SAFETY_FEATURES.filter((k) => !isBlank(model[k])) : [];
      const level = get("ramat_eivzur_betihuty");
      const body = kv([
        ["ניקוד בטיחות", f("nikud_betihut")],
        ["רמת אבזור בטיחותי", level !== null ? `${level} מתוך 8` : null],
        ["כריות אוויר", f("mispar_kariot_avir")],
      ]) + (level !== null ? scale(level, 0, 8, redToGreen, "0 – נמוכה", "8 – גבוהה") : "")
        + (feats.length ? `<div class="subhead">מערכות בטיחות</div><ul class="checks">${feats
          .sort((a, b) => Number(model[b]) - Number(model[a]))
          .map((k) => `<li class="${Number(model[k]) === 1 ? "" : "no"}">${esc(labelOf(k))}</li>`).join("")}</ul>` : "");
      cards.push(card("בטיחות", "🛡️", body));
    }

    // Environment
    const zihum = get("kvutzat_zihum");
    const envBody = kv([
      ["קבוצת זיהום", zihum !== null && Number(zihum) > 0 ? `${zihum} מתוך 15` : null],
      ["מדד ירוק", f("madad_yarok")],
      ["CO2 (WLTP)", get("CO2_WLTP") ? `${get("CO2_WLTP")} גר׳/ק״מ` : null],
      ["NOx (WLTP)", f("NOX_WLTP")],
      ["PM (WLTP)", f("PM_WLTP")],
      ["CO (WLTP)", f("CO_WLTP")],
      ["HC (WLTP)", f("HC_WLTP")],
      ["סוג תקינה", f("sug_tkina_nm")],
      ["סוג ממיר", f("sug_mamir_nm")],
      ["מסנן פליטה הותקן", rec("filter") ? fmtDate(rec("filter").taarich_hatkana) || "כן" : null],
    ]) + (zihum !== null && Number(zihum) > 0 ? scale(zihum, 1, 15, greenToRed, "1 – נקי", "15 – מזהם") : "");
    cards.push(card("סביבה וזיהום", "🌿", envBody));

    // Tyres
    cards.push(card("צמיגים וגרירה", "🛞", kv([
      ["צמיג קדמי", f("zmig_kidmi", "mida_zmig_kidmi"), { ltr: true }],
      ["צמיג אחורי", f("zmig_ahori", "mida_zmig_ahori"), { ltr: true }],
      ["קוד עומס קדמי", f("kod_omes_tzmig_kidmi", "kod_omes_zmig_kidmi")],
      ["קוד עומס אחורי", f("kod_omes_tzmig_ahori", "kod_omes_zmig_ahori")],
      ["קוד מהירות קדמי", f("kod_mehirut_tzmig_kidmi", "kod_mehirut_zmig_kidmi"), { ltr: true }],
      ["קוד מהירות אחורי", f("kod_mehirut_tzmig_ahori", "kod_mehirut_zmig_ahori"), { ltr: true }],
      ["שינוי מידת צמיגים", hist ? fmt("shinui_zmig_ind", hist.shinui_zmig_ind) : null],
      ["וו גרירה", f("grira_nm")],
    ])));

    // History & ownership
    if (owners.length || hist) {
      const timeline = owners.length ? `<div class="subhead">בעלויות לאורך השנים</div><ol class="timeline">${owners.map((o, i) =>
        `<li><b>${esc(String(o.baalut || "").trim() || "לא ידוע")}</b><span>${esc(fmtDate(o.baalut_dt) || "")} · יד ${i + 1}${i === owners.length - 1 ? " (נוכחית)" : ""}</span></li>`).join("")}</ol>` : "";
      const body = kv(hist ? [
        ["בעלות מקורית", f("mkoriut_nm")],
        ["ק״מ בטסט האחרון", km > 0 ? `${fmtNum(km)} ק״מ` : null],
        ["שינוי מבנה", fmt("shinui_mivne_ind", hist.shinui_mivne_ind)],
        ["הותקן גפ״מ", fmt("gapam_ind", hist.gapam_ind)],
        ["שינוי צבע", fmt("shnui_zeva_ind", hist.shnui_zeva_ind)],
      ] : []) + timeline;
      cards.push(card("היסטוריה ובעלויות", "🕘", body, { count: owners.length ? `${owners.length} בעלויות` : "" }));
    }

    // Recalls
    {
      let body;
      if (recallRows.length) {
        body = recallRows.map((r) => {
          const d = recallInfo.get(r.RECALL_ID) || {};
          const site = d.WEBSITE ? String(d.WEBSITE).trim() : "";
          const href = site ? (/^https?:/i.test(site) ? site : `https://${site.toLowerCase()}`) : "";
          return `<div class="recall">
            <div class="recall__top"><span class="badge badge--bad">ריקול #${esc(r.RECALL_ID)}</span>
              ${r.SUG_RECALL ? `<span class="badge">${esc(r.SUG_RECALL)}</span>` : ""}
              ${r.SUG_TAKALA ? `<span class="badge">${esc(r.SUG_TAKALA)}</span>` : ""}</div>
            <p>${esc(r.TEUR_TAKALA || d.TEUR_TAKALA || "")}</p>
            ${d.OFEN_TIKUN ? `<p><b>אופן התיקון:</b> ${esc(d.OFEN_TIKUN)}</p>` : ""}
            <p class="meta">${[
              r.TAARICH_PTICHA ? `נפתח ב־${esc(fmtDate(r.TAARICH_PTICHA))}` : "",
              d.YEVUAN_TEUR ? `יבואן: ${esc(String(d.YEVUAN_TEUR).trim())}` : "",
              d.TELEPHONE ? `טלפון: <span class="ltr">${esc(d.TELEPHONE)}</span>` : "",
              href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">אתר היבואן</a>` : "",
            ].filter(Boolean).join(" · ")}</p></div>`;
        }).join("");
      } else if (!out.recalls?.error) {
        body = `<p class="empty-note">✓ אין ריקולים פתוחים לרכב זה במאגר משרד התחבורה.</p>`;
      }
      cards.push(card("ריקולים", "🔧", body, { count: recallRows.length ? `${recallRows.length} פתוחים` : "" }));
    }

    // Market
    const counts = rec("counts");
    if (rec("price") || counts) {
      const active = Number(counts?.mispar_rechavim_pailim) || 0;
      const inactive = Number(counts?.mispar_rechavim_le_pailim) || 0;
      cards.push(card("מחיר ושוק", "💰", kv([
        ["מחיר מחירון (כחדש)", get("mehir") ? `₪${fmtNum(get("mehir"))}` : null],
        ["יבואן", f("shem_yevuan")],
        ["רכבים פעילים מאותו דגם ושנה", counts ? fmtNum(active) : null],
        ["ירדו מהכביש מאותו דגם ושנה", counts ? fmtNum(inactive) : null],
        ["שיעור שירדו מהכביש", counts && active + inactive > 0 ? `${((inactive / (active + inactive)) * 100).toFixed(1)}%` : null],
      ])));
    }

    // Permits & tags
    const permits = kv([
      ["תג חניה לנכה", disabled ? `הונפק ${fmtDate(disabled["TAARICH HAFAKAT TAG"]) || ""}`.trim() : null],
      ["סוג תג נכה", disabled && !isBlank(disabled["SUG TAV"]) ? `קוד ${disabled["SUG TAV"]}` : null],
      ["הנחה על מערכות בטיחות", rec("safetyDiscount") ? `זכאי (עודכן ${fmtDate(rec("safetyDiscount").updated_dt) || "—"})` : null],
      ["חובת נקודות עיגון למטען", rec("cargo") ? `כן${rec("cargo").sug_rechev_EU_cd ? ` (קטגוריה ${rec("cargo").sug_rechev_EU_cd})` : ""}` : null],
      ["רכב ציבורי", rec("public") ? `${String(rec("public").sug_rechev_nm || "כן").trim()}` : null],
    ]);
    cards.push(card("תגים והרשאות", "🏷️", permits));

    /* --- raw data --- */
    const raw = Object.values(out).filter((d) => d.records.length).map((d) => {
      const rows = d.records.map((r, i) => {
        const cells = Object.entries(r).filter(([k]) => k !== "_id").map(([k, v]) =>
          `<tr><th>${esc(labelOf(k))}</th><td>${isBlank(v) ? "—" : esc(fmt(k, v) ?? String(v))}</td><td><code>${esc(k)}</code></td></tr>`).join("");
        return `${d.records.length > 1 ? `<tr><th colspan="3">רשומה ${i + 1}</th></tr>` : ""}${cells}`;
      }).join("");
      return `<details><summary>${esc(d.src.title)}<small>${d.records.length} ${d.records.length === 1 ? "רשומה" : "רשומות"} · <a href="${esc(d.url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">API</a></small></summary>
        <div class="tablewrap"><table>${rows}</table></div></details>`;
    }).join("");

    const paid = window.PaidReports && primarySrc ? window.PaidReports.html(plate) : "";
    results.innerHTML = `${callouts}${summary}${paid}<div class="grid">${cards.join("")}</div>
      <section class="raw"><h2 style="font-size:20px;margin:28px 0 12px">כל הנתונים הגולמיים</h2>${raw}
      <p class="sources-note">נבדקו ${data.total} מאגרים של משרד התחבורה ב־data.gov.il.</p></section>`;
  }

  function renderError() {
    results.innerHTML = `<div class="notfound"><h2>לא הצלחנו להתחבר למאגרי המידע</h2>
      <p>ייתכן שיש בעיית רשת או ש־data.gov.il אינו זמין כרגע. נסו שוב בעוד מספר רגעים.</p></div>`;
  }

  /* ---------------- flow ---------------- */

  let currentToken = 0;

  async function run(rawPlate, { push = true } = {}) {
    const plate = normalizePlate(rawPlate);
    if (!plate) {
      errorEl.textContent = "יש להקליד מספר רכב תקין (4–8 ספרות).";
      errorEl.hidden = false;
      input.focus();
      return;
    }
    errorEl.hidden = true;
    input.value = formatPlate(plate);
    if (push) {
      const url = new URL(location.href);
      url.searchParams.set("plate", plate);
      history.pushState({ plate }, "", url);
    }
    document.title = `${formatPlate(plate)} – רכב שקוף`;
    hero.classList.add("is-compact");
    results.innerHTML = $("#tplLoading").innerHTML;
    btn.disabled = true;

    const token = ++currentToken;
    try {
      const data = await lookup(plate);
      if (token !== currentToken) return;
      render(data);
      if (data.found) saveRecent(plate);
    } catch (e) {
      if (token !== currentToken) return;
      console.error(e);
      renderError();
    } finally {
      if (token === currentToken) btn.disabled = false;
    }
  }

  function saveRecent(plate) {
    const list = [plate, ...store.get("recentPlates", []).filter((p) => p !== plate)].slice(0, 6);
    store.set("recentPlates", list);
    renderRecent();
  }

  function renderRecent() {
    const list = store.get("recentPlates", []);
    const wrap = $("#recent");
    if (!Array.isArray(list) || !list.length) { wrap.hidden = true; return; }
    $("#recentList").innerHTML = list.map((p) => `<button type="button" class="chip" data-plate="${esc(p)}">${esc(formatPlate(p))}</button>`).join("");
    wrap.hidden = false;
  }

  form.addEventListener("submit", (e) => { e.preventDefault(); run(input.value); });
  $("#recentList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-plate]");
    if (b) run(b.dataset.plate);
  });
  input.addEventListener("input", () => { errorEl.hidden = true; });

  window.addEventListener("popstate", () => {
    const p = new URL(location.href).searchParams.get("plate");
    if (p) run(p, { push: false });
    else { results.innerHTML = ""; hero.classList.remove("is-compact"); input.value = ""; }
  });

  // Theme toggle (remembers choice per browser)
  const root = document.documentElement;
  const savedTheme = store.get("theme", null);
  if (savedTheme === "light" || savedTheme === "dark") root.dataset.theme = savedTheme;
  $("#themeToggle").addEventListener("click", () => {
    const isDark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = isDark ? "light" : "dark";
    store.set("theme", root.dataset.theme);
  });

  renderRecent();
  const initial = new URL(location.href).searchParams.get("plate");
  if (initial) run(initial, { push: false });
})();
