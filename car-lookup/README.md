# רכב שקוף – Israeli car lookup

Type an Israeli license plate number and see everything the Ministry of Transport
publishes for free about that vehicle on [data.gov.il](https://data.gov.il).

The site is plain static files: HTML, CSS and JavaScript, with no build step and
no server code. Your browser calls the public data.gov.il API directly. The API
allows cross-origin requests and needs no key.

## Run it locally

Opening `index.html` by double-clicking usually works. Some browsers limit pages
opened with `file://`, so a tiny local server is safer:

```bash
cd car-lookup
python3 -m http.server 8000
```

Then open http://localhost:8000. Links like `http://localhost:8000/?plate=74110602`
open a specific car directly.

## Deploy

Upload the folder to any static host:

- **GitHub Pages:** push the files to a repository, then go to Settings → Pages →
  "Deploy from a branch".
- **Netlify or Cloudflare Pages:** drag and drop the folder into the dashboard.

## What it shows

The site queries 18 datasets by plate number in parallel. It then runs follow-up
lookups by model code and by recall ID.

| Section | Dataset (data.gov.il) |
|---|---|
| Registration, test date, license validity, VIN, color, tires | מספרי רישוי של כלי רכב פרטיים ומסחריים (2 files) |
| Mileage at last test, structural, LPG and color changes, original ownership | היסטוריית כלי רכב פרטיים (1) |
| Ownership history | היסטוריית כלי רכב פרטיים (2) |
| Open recalls and recall details | כלי רכב שלא ביצעו ריקול + הודעות יצרני הרכב RECALL |
| Model specs: engine, horsepower, safety systems, emissions | תוצרים ודגמים של כלי רכב WLTP |
| New-car list price and importer | יבואנים ומחירוני רכב חדש |
| Number of the same model and year on and off the road | מאגר כמויות כלי רכב לפי תוצר, דגם ושנת יצור |
| Status: inactive, scrapped (3 files), disabled parking tag | various |
| Motorcycles, heavy vehicles, public vehicles, personal imports | various |
| Safety-system discount, emission filter, cargo anchoring | various |

Every dataset's raw fields are also listed under **"כל הנתונים הגולמיים"** at the
bottom of each result, with a link to the exact API query.

## Paid official reports (optional)

Each car's result page can offer two official reports that aren't in the open
data, ordered and paid for on this site:

| Report | Official source | Official fee | Site price |
|---|---|---|---|
| Pawns (דוח משכונות) | Pawns Registrar, Ministry of Justice | about 10–12 ₪ | 19 ₪ |
| Insurance claims (דוח סליקה) | Insurance companies' clearing center | about 12 ₪ | 19 ₪ |

How an order works:

1. The customer ticks the reports, enters their name, email and optionally a
   phone number, and agrees to the terms.
2. The payment provider's page opens inside the order window (or the site
   redirects to it). The provider emails you each order with its order number,
   plate and reports.
3. You order the official report and email the PDF to the customer. For the
   insurance claims report, first email the customer for the registered owner's
   ID number and consent: the clearing center requires both. The site doesn't
   collect ID numbers, because it has no server to keep them safe.
4. After paying, the customer returns to `?order=success`, which shows a
   thank-you message.

**Status:** payments aren't connected yet, so the section is hidden from visitors.
To preview it, open any car with `?payments=preview`, for example
`?payments=preview&plate=74110602`. The order form works there but stops before
payment.

**Going live:** edit `payments.js`. Add the provider's payment-page link as
`checkoutUrl`, fill in your business details (Israeli consumer law requires them
for online sales), have a lawyer review the draft terms in `orders.js`, then set
`enabled: true`.

Files: `payments.js` holds settings and prices; `orders.js` holds the reports
card, order window and payment hand-off.

## Files

- `index.html`: page structure.
- `styles.css`: design, including light and dark themes.
- `datasets.js`: dataset resource IDs and Hebrew field labels. Edit this file to add
  datasets or rename labels.
- `app.js`: lookup, joins and rendering.
- `payments.js`, `orders.js`: paid official reports. See above.

## Disclaimer

The data is shown as published by the Ministry of Transport. It may be out of date,
and it is not a substitute for a professional vehicle inspection.
