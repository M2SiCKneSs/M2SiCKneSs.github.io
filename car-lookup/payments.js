/*
 * Paid reports: settings you edit once you choose a payment provider.
 *
 * While `enabled` is false the paid-reports section is hidden from visitors.
 * Add ?payments=preview to the address to see it anyway; in preview mode the
 * order form works but stops before payment.
 *
 * To go live:
 *   1. Open an account with a payment provider whose payment page can receive
 *      the amount and a description in its link (e.g. Grow/Meshulam, PayPlus,
 *      Cardcom). Their payment page also emails you every order.
 *   2. Put that link in `checkoutUrl`, using the placeholders below where the
 *      provider expects each value.
 *   3. Set the provider's "success" return address to:
 *      https://m2sickness.github.io/car-lookup/?order=success
 *   4. Fill in `business` (required by consumer-protection law for online sales).
 *   5. Set `enabled: true`.
 *
 * Placeholders for checkoutUrl (each is URL-encoded automatically):
 *   {amount} {description} {orderId} {plate} {name} {email} {phone} {successUrl}
 */
const PAYMENTS = {
  enabled: false,

  // "iframe" shows the provider's payment page inside the site's order window;
  // "redirect" sends the customer to it (use it if the provider blocks iframes).
  mode: "iframe",

  checkoutUrl: "", // e.g. "https://pay.example.co.il/page/XXXX?sum={amount}&description={description}&email={email}&full_name={name}&phone={phone}"

  currency: "₪",
  pricesIncludeVat: true,
  deliveryHours: 24,

  business: {
    name: "",    // business or owner name as registered (עוסק / חברה)
    id: "",      // ע.מ / ח.פ
    address: "",
    email: "",   // where customers send cancellations and questions
    phone: "",
  },
};

/** The reports offered. Prices are per report, in PAYMENTS.currency. */
const PAID_REPORTS = [
  {
    key: "pawns",
    title: "דוח משכונות",
    price: 19,
    source: "רשם המשכונות, משרד המשפטים",
    summary: "האם הרכב משמש בטוחה להלוואה. רכב ממושכן עלול להיתפס גם אחרי שקניתם אותו.",
    bullets: ["משכונות פעילים על הרכב", "שם הנושה ומועד הרישום", "דוח רשמי חתום דיגיטלית"],
    needsOwnerId: false,
  },
  {
    key: "claims",
    title: "דוח עבר ביטוחי (סליקה)",
    price: 19,
    source: "מרכז הסליקה של חברות הביטוח",
    summary: "תאונות ותביעות ביטוח שדווחו על הרכב בשנים האחרונות.",
    bullets: ["תביעות ותאונות שדווחו לחברות הביטוח", "ירידת ערך, גניבה ואובדן גמור", "כ־7 השנים האחרונות"],
    needsOwnerId: true,
  },
];
