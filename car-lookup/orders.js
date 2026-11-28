/* Paid official reports: selection card, order window and payment hand-off.
 * Settings live in payments.js. Exposes window.PaidReports.html(plate). */
(() => {
  "use strict";

  const params = new URLSearchParams(location.search);
  const preview = params.get("payments") === "preview";
  const active = PAYMENTS.enabled || preview;
  const live = PAYMENTS.enabled && !!PAYMENTS.checkoutUrl;
  const cur = PAYMENTS.currency || "₪";

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => `${n} ${cur}`;
  const byKey = Object.fromEntries(PAID_REPORTS.map((r) => [r.key, r]));
  const biz = PAYMENTS.business || {};
  const fill = (v) => (v ? esc(v) : `<mark>[להשלמה]</mark>`);

  /* ---------- result-page card ---------- */

  function html(plate) {
    if (!active) return "";
    const tiles = PAID_REPORTS.map((r) => `
      <label class="paid__opt">
        <input type="checkbox" name="paidReport" value="${esc(r.key)}" checked>
        <span class="paid__box">
          <span class="paid__top"><b>${esc(r.title)}</b><span class="paid__price">${esc(money(r.price))}</span></span>
          <span class="paid__src">${esc(r.source)}</span>
          <span class="paid__sum">${esc(r.summary)}</span>
          <ul>${r.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>
          ${r.needsOwnerId ? `<span class="paid__note">נדרשים ת.ז. של בעל הרכב והסכמתו</span>` : ""}
        </span>
      </label>`).join("");
    const total = PAID_REPORTS.reduce((s, r) => s + r.price, 0);
    return `<section class="paid" data-plate="${esc(plate)}" aria-labelledby="paidTitle">
      <div class="paid__head">
        <div><h2 id="paidTitle">דוחות רשמיים נוספים</h2>
        <p>מידע שלא מתפרסם במאגרים הפתוחים. אנחנו מזמינים עבורכם את הדוח הרשמי ושולחים אותו למייל תוך ${esc(PAYMENTS.deliveryHours)} שעות.</p></div>
        ${preview && !live ? `<span class="badge badge--warn">תצוגה מקדימה – התשלום עדיין לא מחובר</span>` : ""}
      </div>
      <div class="paid__opts">${tiles}</div>
      <div class="paid__foot">
        <span class="paid__total">סה״כ: <b data-paid-total>${esc(money(total))}</b>${PAYMENTS.pricesIncludeVat ? ` <small>כולל מע״מ</small>` : ""}</span>
        <button type="button" class="btn btn--dark" data-order-open>להזמנה</button>
      </div>
    </section>`;
  }

  const selectedKeys = (section) => [...section.querySelectorAll('input[name="paidReport"]:checked')].map((i) => i.value);
  const sumOf = (keys) => keys.reduce((s, k) => s + (byKey[k]?.price || 0), 0);

  document.addEventListener("change", (e) => {
    const section = e.target.closest(".paid");
    if (!section || e.target.name !== "paidReport") return;
    const keys = selectedKeys(section);
    section.querySelector("[data-paid-total]").textContent = money(sumOf(keys));
    section.querySelector("[data-order-open]").disabled = keys.length === 0;
  });

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-order-open]");
    if (!btn) return;
    const section = btn.closest(".paid");
    openOrder(section.dataset.plate, selectedKeys(section));
  });

  /* ---------- order window ---------- */

  let dialog;
  let order = null;

  function termsHtml() {
    return `<ol>
      <li>השירות: הזמנת הדוח הרשמי ממקור המידע (רשם המשכונות במשרד המשפטים או מרכז הסליקה של חברות הביטוח) עבור הלקוח, ושליחתו לכתובת הדוא״ל שנמסרה. האתר אינו הגוף המנפיק ואינו אחראי לתוכן הדוח.</li>
      <li>זמן אספקה: עד ${esc(PAYMENTS.deliveryHours)} שעות בימי עסקים ממועד התשלום.</li>
      <li>דוח עבר ביטוחי מופק רק בהסכמת בעל הרכב הרשום ובצירוף מספר תעודת הזהות שלו. אם הפרטים לא יתקבלו תוך 7 ימים, ההזמנה תבוטל והתשלום עבור הדוח יוחזר.</li>
      <li>אם לא ניתן להפיק דוח שהוזמן, יוחזר מלוא התשלום עבורו.</li>
      <li>ביטול: ניתן לבטל הזמנה כל עוד הדוח טרם הוזמן ממקור המידע, בהודעה לכתובת ${fill(biz.email)}.</li>
      <li>פרטי העסק: ${fill(biz.name)}, ${fill(biz.id)}, ${fill(biz.address)}, טלפון ${fill(biz.phone)}.</li>
    </ol>`;
  }

  function buildDialog() {
    dialog = document.createElement("dialog");
    dialog.className = "order";
    dialog.setAttribute("dir", "rtl");
    dialog.setAttribute("aria-labelledby", "orderTitle");
    dialog.innerHTML = `
      <div class="order__head">
        <h2 id="orderTitle">הזמנת דוחות</h2>
        <button type="button" class="order__x" data-order-close aria-label="סגירה">✕</button>
      </div>
      <form class="order__form" id="orderForm" novalidate>
        <div class="order__car" id="orderCar"></div>
        <ul class="order__lines" id="orderLines"></ul>
        <div class="order__fields">
          <label for="orderName">שם מלא<input id="orderName" name="name" autocomplete="name" required></label>
          <label for="orderEmail">דוא״ל לשליחת הדוחות<input id="orderEmail" name="email" type="email" dir="ltr" autocomplete="email" required></label>
          <label for="orderPhone"><span>טלפון נייד <small>(לא חובה)</small></span><input id="orderPhone" name="phone" type="tel" dir="ltr" inputmode="tel" autocomplete="tel" placeholder="05X-XXXXXXX"></label>
        </div>
        <label class="order__check" id="ownerConsentRow" for="orderOwnerConsent">
          <input type="checkbox" id="orderOwnerConsent">
          <span>ידוע לי שלהפקת דוח העבר הביטוחי נדרשים מספר תעודת הזהות של בעל הרכב הרשום והסכמתו. נבקש אותם ממך בדוא״ל אחרי התשלום.</span>
        </label>
        <label class="order__check" for="orderTerms">
          <input type="checkbox" id="orderTerms">
          <span>קראתי ואני מסכים/ה ל<button type="button" class="linkish" data-terms-toggle>תנאי השירות</button></span>
        </label>
        <div class="order__terms" id="orderTermsText" hidden>${termsHtml()}</div>
        <p class="order__error" id="orderError" role="alert" hidden></p>
        <button type="submit" class="btn btn--primary order__pay" id="orderPay"></button>
        <p class="order__fine">התשלום מתבצע בעמוד מאובטח של חברת הסליקה. פרטי האשראי לא נשמרים באתר.</p>
      </form>
      <div class="order__pane" id="orderPane" hidden></div>`;
    document.body.appendChild(dialog);

    dialog.addEventListener("click", (e) => {
      if (e.target.closest("[data-order-close]")) dialog.close();
      if (e.target.closest("[data-terms-toggle]")) {
        const t = dialog.querySelector("#orderTermsText");
        t.hidden = !t.hidden;
      }
      if (e.target.closest("[data-order-back]")) showForm();
    });
    dialog.querySelector("#orderForm").addEventListener("submit", onSubmit);
  }

  function showForm() {
    dialog.querySelector("#orderForm").hidden = false;
    dialog.querySelector("#orderPane").hidden = true;
  }

  function formatPlate(s) {
    s = String(s);
    if (s.length === 8) return `${s.slice(0, 3)}-${s.slice(3, 5)}-${s.slice(5)}`;
    if (s.length === 7) return `${s.slice(0, 2)}-${s.slice(2, 5)}-${s.slice(5)}`;
    return s;
  }

  function openOrder(plate, keys) {
    if (!keys.length) return;
    if (!dialog) buildDialog();
    order = { plate, keys, total: sumOf(keys) };
    dialog.querySelector("#orderCar").innerHTML = `רכב מספר <b class="ltr">${esc(formatPlate(plate))}</b>`;
    dialog.querySelector("#orderLines").innerHTML = keys.map((k) =>
      `<li><span>${esc(byKey[k].title)}</span><span>${esc(money(byKey[k].price))}</span></li>`).join("")
      + `<li class="order__sum"><span>סה״כ לתשלום${PAYMENTS.pricesIncludeVat ? " (כולל מע״מ)" : ""}</span><span>${esc(money(order.total))}</span></li>`;
    dialog.querySelector("#ownerConsentRow").hidden = !keys.some((k) => byKey[k].needsOwnerId);
    dialog.querySelector("#orderPay").textContent = `לתשלום ${money(order.total)}`;
    dialog.querySelector("#orderError").hidden = true;
    showForm();
    dialog.showModal();
    dialog.querySelector("#orderName").focus();
  }

  function newOrderId() {
    const d = new Date();
    const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
    return `RS-${ymd}-${rnd}`;
  }

  function onSubmit(e) {
    e.preventDefault();
    const f = e.currentTarget;
    const err = dialog.querySelector("#orderError");
    const name = f.name.value.trim();
    const email = f.email.value.trim();
    const phone = f.phone.value.replace(/[\s-]/g, "");
    const problems = [];
    if (name.length < 2) problems.push("יש למלא שם מלא.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.push("כתובת הדוא״ל לא תקינה.");
    if (phone && !/^0\d{8,9}$/.test(phone)) problems.push("מספר הטלפון לא תקין.");
    if (!dialog.querySelector("#ownerConsentRow").hidden && !f.querySelector("#orderOwnerConsent").checked)
      problems.push("יש לאשר שתוכלו להשיג את פרטי בעל הרכב לדוח העבר הביטוחי.");
    if (!f.querySelector("#orderTerms").checked) problems.push("יש לאשר את תנאי השירות.");
    if (problems.length) { err.textContent = problems.join(" "); err.hidden = false; return; }
    err.hidden = true;

    const id = newOrderId();
    order = {
      ...order, name, email, phone, id,
      description: `${order.keys.map((k) => byKey[k].title).join(" + ")} | רכב ${order.plate} | הזמנה ${id}`,
    };
    const successUrl = new URL(location.pathname, location.origin);
    successUrl.searchParams.set("order", "success");
    successUrl.searchParams.set("id", order.id);
    order.successUrl = successUrl.href;

    if (live) return goToPayment();
    showPreviewSummary();
  }

  function checkoutHref() {
    const vals = { amount: order.total, description: order.description, orderId: order.id, plate: order.plate,
      name: order.name, email: order.email, phone: order.phone, successUrl: order.successUrl };
    return PAYMENTS.checkoutUrl.replace(/\{(\w+)\}/g, (m, k) => (k in vals ? encodeURIComponent(vals[k]) : m));
  }

  function goToPayment() {
    const href = checkoutHref();
    if (PAYMENTS.mode === "redirect") { location.href = href; return; }
    const pane = dialog.querySelector("#orderPane");
    pane.innerHTML = `<div class="order__payhead"><button type="button" class="linkish" data-order-back>→ חזרה לפרטים</button><span>הזמנה ${esc(order.id)} · ${esc(money(order.total))}</span></div>
      <iframe class="order__iframe" src="${esc(href)}" title="עמוד תשלום מאובטח" allow="payment"></iframe>`;
    dialog.querySelector("#orderForm").hidden = true;
    pane.hidden = false;
  }

  function showPreviewSummary() {
    const pane = dialog.querySelector("#orderPane");
    pane.innerHTML = `<div class="order__preview">
        <span class="badge badge--warn">תצוגה מקדימה</span>
        <h3>כאן ייפתח עמוד התשלום</h3>
        <p>התשלום עדיין לא מחובר. אחרי חיבור ספק סליקה, הלקוח ישלם כאן בלי לצאת מהאתר, וההזמנה תישלח אליך בדוא״ל עם הפרטים הבאים:</p>
        <dl class="kv">
          <dt>מספר הזמנה</dt><dd class="ltr">${esc(order.id)}</dd>
          <dt>תיאור</dt><dd>${esc(order.description)}</dd>
          <dt>סכום</dt><dd>${esc(money(order.total))}</dd>
          <dt>לקוח</dt><dd>${esc(order.name)}</dd>
          <dt>דוא״ל</dt><dd class="ltr">${esc(order.email)}</dd>
          ${order.phone ? `<dt>טלפון</dt><dd class="ltr">${esc(order.phone)}</dd>` : ""}
        </dl>
        <button type="button" class="btn btn--dark" data-order-back>חזרה לטופס</button>
      </div>`;
    dialog.querySelector("#orderForm").hidden = true;
    pane.hidden = false;
  }

  /* ---------- return from payment ---------- */

  if (params.get("order") === "success") {
    const id = (params.get("id") || "").replace(/[^\w-]/g, "").slice(0, 20);
    const note = document.createElement("div");
    note.className = "callout callout--ok order-thanks";
    note.setAttribute("role", "status");
    note.innerHTML = `✓ <div><b>תודה! ההזמנה${id ? ` <span class="ltr">${esc(id)}</span>` : ""} התקבלה.</b> הדוחות יישלחו לדוא״ל שמסרת תוך ${esc(PAYMENTS.deliveryHours)} שעות. אם הזמנת דוח עבר ביטוחי, נפנה אליך בדוא״ל לקבלת פרטי בעל הרכב.</div>`;
    document.querySelector("#hero .hero__inner")?.appendChild(note);
  }

  /* ---------- business details in the footer (required for online sales) ---------- */

  if (PAYMENTS.enabled && biz.name) {
    const p = document.createElement("p");
    p.className = "footer__biz";
    p.textContent = [biz.name, biz.id, biz.address, biz.email, biz.phone].filter(Boolean).join(" · ");
    document.querySelector(".footer .wrap")?.appendChild(p);
  }

  window.PaidReports = { html };
})();
