# Rich Help Tooltip

A PCF control for model-driven apps (Dynamics 365 / Power Apps) that adds a **help icon next to a field**. Clicking the icon, or resting the mouse on it, opens a popover with formatted help: headings, bold text, lists, tables, links and images.

The field itself keeps working like the standard one. The control only adds the help.

<img src="docs/images/demo.gif" alt="Clicking the information icon next to Account Name opens a help popover with a title, bold text, a list and links. Closing it and resting the mouse on the lightbulb next to Main Phone shows a short tip." width="700">

## Why

Out of the box, a model-driven form can only show a column's description as a plain-text tooltip on the label. That's fine for a single sentence, but not for real guidance: no formatting, no lists, no links, and most users never find it.

Rich Help Tooltip puts a visible icon right next to the field and lets you write the help in HTML, directly on the form. You don't need new columns, web resources or JavaScript.

<img src="docs/images/fields.png" alt="Account Name with an information icon and Main Phone with a lightbulb icon, next to standard fields that look the same" width="550">

## Features

- **Rich help content.** Write the help as HTML in the form designer: headings, bold and italic text, lists, simple tables, links and images.
- **A native-looking editor.** The control renders the column's own editor, so it sits on the form like any other field. The value is saved when the user leaves the field or presses Ctrl+S, and also on Enter in single-line editors (in multi-line editors, Enter adds a new line). Business rules, OnChange scripts, required and read-only states keep working.
- **Text and number columns.** Single line of text (text, text area, email, phone, URL, ticker symbol), multiple lines of text, whole number, decimal, floating point and currency.
- **Numbers like the native field.** Numbers are read and shown with the user's own separators, currency columns show the record's currency symbol, values are rounded to the column's precision, and an invalid number shows the same error message as the standard field.
- **Action buttons.** Email, phone and URL fields keep their action button: send an email, call the number (which also opens a Phone Call quick create form, like the native field), or open the site.
- **Click or hover.** Open the help on click, or as a quick preview when the mouse rests on the icon.
- **Five icons.** Information, Question, Lightbulb, Warning and Book.
- **Learn more link.** An optional link at the bottom of the popover. The icon can also open that link directly.
- **Accessible.** It works with the keyboard (Tab, Enter, Space, Escape) and with screen readers. Each help button gets its own name, such as "Help: Account Name".
- **Follows the app theme**, dark mode included.
- **Safe.** The help HTML is sanitized before it is shown: scripts, styles, event handlers and dangerous links are removed.

<p>
  <img src="docs/images/hover.png" alt="Hovering the lightbulb icon next to Main Phone shows a short tip" width="410">
  <img src="docs/images/hover-dark.png" alt="The same tip in dark mode" width="410">
</p>

## Adding it to a form

1. Open the table's form in the modern form designer.
2. Select the column that needs help.
3. In the properties pane, open **Components**, choose **+ Component** and pick **Rich help tooltip**.
4. In **Help content (HTML)**, type or paste the help. Leave **Bind to table column** unchecked, so the help is stored with the form.
5. Optionally, set a title, choose an icon and add a Learn more link.
6. Select **Done**, then **Save and publish**.

Repeat for each field that needs help. Every field has its own help text and settings.

If a field has no help content and no Learn more link, the icon is not shown, and the field looks like a standard field. If it only has a Learn more link, the icon opens that link directly.

## Properties

### Help

| Property | What it does | Default |
| --- | --- | --- |
| **Column** | The column the control is placed on. The control shows this column's editor and saves the value back to it. | — |
| **Help content (HTML)** | The help shown in the popover, as HTML. See [Writing help content](#writing-help-content). | — |
| **Title** | A heading at the top of the popover. | No title |
| **Icon** | The icon next to the field: Information, Question, Lightbulb, Warning or Book. | Information |
| **Open on** | **Click**: the popover opens when the icon is clicked. **Hover**: it opens when the mouse rests on the icon and closes shortly after the mouse leaves. Keyboard users open it with Enter or Space either way. | Click |
| **Icon click action** | **Open popover**: the icon opens the help. **Open Learn more URL**: clicking the icon opens the Learn more link. With **Open on** set to Hover, the help still appears when the mouse rests on the icon or when the icon gets keyboard focus; with Click, the help is not shown. | Open popover |
| **Learn more URL** | A link shown at the bottom of the popover. Use an `https://` address or a path in your environment that starts with `/`. Other kinds of links, such as `javascript:`, are ignored and no link is shown. | No link |
| **Learn more label** | The text of that link. | "Learn more" |
| **Maximum width (px)** | The widest the popover can be, from 160 to 900 pixels. On narrow screens it uses the space available. | 360 |
| **Accessible name** | The name screen readers announce for the help button. | "Help: " + the field's label |

### Editor

| Property | What it does | Default |
| --- | --- | --- |
| **Editor layout** | Text columns only. **Auto**: a single line, unless the column can hold more than 4,000 characters. **Single line** or **Multiple lines**: always that layout. | Auto |
| **Rows (multiline)** | The height of a multi-line editor, in rows (1 to 20). | 4 |
| **Grow with content (multiline)** | **Yes**: the editor grows with its text, like the native field, starting at Rows. **No**: it stays at Rows and scrolls. | No |
| **Placeholder** | The text shown while the field is empty. | `---`, like the native fields |
| **Currency** | Currency columns only. Bind it to the table's **Currency** column so the symbol changes as soon as the user picks another currency, before the record is saved. If you leave it unbound, the saved record's currency is used. | Unbound |

## Writing help content

The help is plain HTML. A short example:

```html
<p>Use the customer's <strong>registered legal name</strong>, exactly as it appears on invoices and contracts.</p>
<ul>
  <li>No abbreviations or internal nicknames.</li>
  <li>For subsidiaries, add the country: <em>Contoso (Portugal)</em>.</li>
  <li>Search for duplicates before creating a new account.</li>
</ul>
<p>Questions? Ask the <a href="https://contoso.sharepoint.com/sites/data-quality">data quality team</a>.</p>
```

With the title *Account name* and a Learn more link, it looks like this:

<img src="docs/images/popover.png" alt="The Account Name field with its help popover open: a title, a paragraph with bold text, a bulleted list, an inline link and a Learn more link" width="900">

<br>

There is a longer example in [`docs/example-help-content.html`](docs/example-help-content.html), and the same content on a single line, ready to paste, in [`docs/example-help-content.min.html`](docs/example-help-content.min.html).

**What you can use:**

- Text: `h1`–`h6`, `p`, `br`, `hr`, `strong`, `b`, `em`, `i`, `u`, `s`, `small`, `mark`, `sub`, `sup`, `code`, `pre`, `blockquote`, `span`, `div`
- Lists: `ul`, `ol`, `li`, `dl`, `dt`, `dd`
- Tables: `table`, `thead`, `tbody`, `tfoot`, `tr`, `th`, `td`, `caption`
- Links and images: `a`, `img`, `figure`, `figcaption`

Everything else is removed, including `style`, `class` and `id` attributes, so the help always matches the form's look.

**Links** can use `https:`, `http:`, `mailto:` and `tel:`, or a path in your environment such as `/main.aspx?...`. They always open in a new tab.

**Images** must use HTTPS, or be web resources in your own solution, for example:

```html
<img src="/WebResources/nl_credit_review.png" alt="Credit review flow" width="320">
```

Images are loaded with the form, so the popover opens at its full size straight away.

## Requirements and limitations

- Model-driven apps only (Dynamics 365 and Power Apps). Canvas apps are not supported.
- Supported column types: single line of text (text, text area, email, phone, URL, ticker symbol), multiple lines of text, whole number (no format), decimal, floating point and currency.
- The help content is set per form and has a single value, so it is not translated with the user's language.
- The control's own texts, such as "Close", "Learn more" and its error messages, are in English only.

## Deploy

To push the control from source to your own environment (for development and testing):

1. Create an authentication profile:
   ```bash
   pac auth create --url https://xyz.crm.dynamics.com
   ```
2. If you already have profiles, list them and select the one you want:
   ```bash
   pac auth list
   pac auth select --index <index of the profile>
   ```
3. Push the control:
   ```bash
   pac pcf push -pp <your publisher prefix>
   ```

## License

[MIT](LICENSE)
