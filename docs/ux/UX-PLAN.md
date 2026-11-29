# UX plan

This plan uses the [Laws of UX](https://lawsofux.com) to design the screens of godown. The mockups are in [mockups.html](mockups.html). Open the file in a browser.

## 1. Who uses the app, and where

| User | When | Where | What makes it hard |
|---|---|---|---|
| Shop worker | Late at night, after closing | At the shop, standing, tired, one hand on the phone | Low comfort with apps. Hindi first. Weak mobile network. |
| Dad (owner) | Early morning, about 5:30 to 7:00 | In the godown, walking between racks, hands full | New to apps. He must trust the numbers before he stops using the paper list. |
| You (owner) | Any time | Anywhere | Few problems. The design is not for you. |

Rule for every screen: **if the worker or your dad must think, the screen is wrong.** The app is a copy of the paper list, made faster. It is not a new way of working.

## 2. Inspiration

I looked at about 60 designs on Dribbble and kept the 8 below. They are designs from other people. Use them only as ideas, and do not copy their art.

| Design | What we take from it |
|---|---|
| [Counter: Inventory & POS App](https://dribbble.com/shots/27879150-Counter-Inventory-POS-App) | Photo tiles that you tap to add, with a number badge on the tile. Category chips that show a count. A dark bar at the bottom with the item count and one green action. A "Close the day" button on the home screen. |
| [Stock Management for Multi-Branch Kitchens](https://dribbble.com/shots/27896355-Stock-Management-Inventory-App-for-Multi-Branch-Kitchens) | Stock count screen: "expected" next to "counted", a red chip for each difference, and a save bar that says "2 differences, 5 items". We use this for the weekly count in step 2. |
| [Inventory app: New order](https://dribbble.com/shots/24559987-Inventory-app-New-order) | Order list with a photo, a − / number / + stepper, and a sticky total bar with one arrow button. An "items" count chip next to the title. |
| [POS waiter app](https://dribbble.com/shots/22934983-POS-waiter-app) | A large PIN keypad for login. Category chips above a list with steppers. A bar that says "5 items selected → View order". |
| [KeepCount: Digital Khata](https://dribbble.com/shots/23464843-KeepCount-Digital-Khata-App-Design) | Khata with two large numbers: "You will give" and "You will get". Red and green amounts in the customer list. We use this for the khata in step 4. |
| [BB-Khata: Bill Book](https://dribbble.com/shots/26151466-BB-Khata-Bill-Book-UI-Design) | One large ₹ number at the top and three large tiles (Expenses, Inventory, Credit). This is good for the money screens in step 3. |
| [Grocery App Design (Orix Creative)](https://dribbble.com/shots/24853206-Grocery-App-Design) | A two-column product grid on a phone, with the add button on the card. |
| [Stockwise: B2B Ordering Platform](https://dribbble.com/shots/27913898-Stockwise-B2B-Ordering-Platform) | Coloured status chips on each order (pending, packed, delivered). We use this for delivery status in step 2. |

Background reading:
- The OkCredit founders sat in shops for hours and made the app simpler after each test ([YourStory](https://yourstory.com/2021/12/okcredit-helping-small-businesses-maintain-credit-transactions)). We must do the same with your dad and one worker.
- [SARAL (CSCW 2021)](https://shivani-kapania.github.io/assets/cscw2021paper.pdf) gives design rules for users with low literacy: use pictures, numbers and short words in place of sentences.

## 3. Five design rules

1. **Copy the paper.** A worker already knows how to write "Vimal 2 box". The tile shows the same name, the same unit and a number.
2. **Repeat, do not type.** Most nights the order is almost the same as the night before. "Copy" must be the first thing that a worker sees.
3. **Big and at the bottom.** Every main button is at least 48 px high and sits in the thumb area at the bottom of the screen.
4. **Always show the state.** "Not sent", "Sent 10:44 pm" and "Saved on phone" are always visible. Nobody must call to check.
5. **One green thing for each screen.** Green means "the next step". Red means "a problem you must fix". Nothing else gets these colours.

## 4. Screens

Each screen lists the laws that matter most for it, then what to change in the code. The code that exists now is step 1 of the plan.

### 4.1 Login (mockup 1)

**Tesler's Law.** Some work cannot go away, but the system can carry it.
→ DO: keep the last phone number on the device, and show "Ravi · Shop 1" with a "Not you?" link. The worker types only the PIN.
→ DON'T: ask for the phone number every time.

**Fitts's Law.** Big targets near the thumb are faster to hit.
→ DO: use an on-screen keypad with keys 54 px high in a 3-column grid. Log in by itself after the last digit.
→ DON'T: use the small system keyboard with a separate "Log in" button.

**Postel's Law.** Accept many inputs.
→ DO: accept "+91 98765 43210", "98765-43210" and "9876543210". This is already done in `normalizePhone`.

**Code:**
- `src/components/login-form.tsx`: add a `PinPad` component with 10 digit buttons and a delete button. After a good login, store `{ phone, name, shopName, pinLength }` in `localStorage`. The phone already knows the PIN length, because the person just typed it.
- Submit the form by itself when the PIN reaches `pinLength` digits. On a new phone, show a "Log in" button until the first good login.

### 4.2 Order screen, worker (mockup 2)

**Paradox of the Active User.** People start to use an app at once and do not read instructions.
→ DO: when the order is empty, show a green card at the top: "Same as Monday? 18 items [Copy]".
→ DON'T: hide "Copy last order" as a small grey button.

**Hick's Law.** More choices make each choice slower.
→ DO: add category chips with counts: "All 42 · Pan masala 9 · Cigarette 12 · Tobacco 8 · Drinks 6". Show the items that the shop orders most first (this is already done).
→ DON'T: show 100 tiles with no way to narrow them, except search.

**Von Restorff Effect.** The item that is different gets noticed.
→ DO: an ordered tile gets a green border, a green background and a round number badge in the corner.
→ DON'T: show the quantity only in the small number field.

**Fitts's Law.**
→ DO: a tap on the photo adds 1 in the selected unit. The + and − buttons stay, and each is 44 px high. Make the − button lighter than the + button.
→ DON'T: make the worker hit a small number field to change the quantity.

**Zeigarnik Effect and Goal-Gradient Effect.** People remember unfinished tasks, and they work faster near the end.
→ DO: make the bottom bar dark, with "7 items · ● Not sent" and a green "Check & send →" button.
→ DON'T: show only a count with no state.

**Postel's Law.**
→ DO: search matches the name, the other names and Hindi names ("Vimal", "vml", "विमल"). The owner adds Hindi names in "Other names".

**Code:**
- `prisma/schema.prisma`: add `category String @default("")` to `Item`. Add a category field on the item form, with a list to select from.
- `src/components/order-editor.tsx`:
  - add the category chip row, with counts from `view.items`
  - replace the "Copy last order" button with the green card when `ordered.length === 0`
  - make the tile photo a `<button>` that adds 1
  - add the number badge
- `src/app/globals.css`:
  - `.sendbar` → a dark floating bar with 16 px corners, 10 px from the screen edges
  - `.tile.on` keeps its green border and gets a `.badge`
  - `.stepper button:first-child` gets the lighter style

### 4.3 Check and send (mockup 3)

**Chunking and Cognitive Load.**
→ DO: show "Step 2 of 2". Show the first 3 lines of the order and "+ 4 more items (Show)", then the cash field, then the note.
→ DON'T: put the full list, the cash and the note in one long form with the same weight.

**Von Restorff Effect.**
→ DO: the cash field is the only field with a green border, and its text is 26 px.

**Fitts's Law.**
→ DO: put the "Send order" button at the bottom of the screen, full width, at least 52 px high.

**Code:** the review part of `order-editor.tsx` already exists. Change its order and styles, and make the button sticky at the bottom.

### 4.4 Sent (mockup 4)

**Peak-End Rule.** People remember the high point and the end of a task.
→ DO: after a good send, show a full screen with a large green check, "Order sent · 10:44 pm", the item count, the cash and the delivery date, then "Change order".
→ DO: when there is no network, show the same screen in amber with "Saved on phone. Sends by itself."
→ DON'T: show a small line of text above the grid.

**Doherty Threshold.** Answer in less than 400 ms.
→ DO: show the "Sending…" state at once when the worker taps. Show the sent screen as soon as the server answers.

**Code:** add a `sent` view to `order-editor.tsx` that shows when `status.kind` is `"sent"` or `"queued"` and the order has not changed since then.

### 4.5 Today, owner (mockup 5)

**Serial Position Effect and Von Restorff Effect.** People notice the first and last items, and the item that is different.
→ DO: put the shops that did not send at the top, with a red border, a "Not sent" chip and a red "Call" button (`tel:` link to the worker's phone).
→ DON'T: sort shops in a fixed order, so that a missing order hides in the middle.

**Goal-Gradient Effect.**
→ DO: show a dark summary card at the top with "4 of 5 shops sent", a progress bar and the total cash.

**Miller's Law.** People keep about 7 things in mind.
→ DO: show only the shop name, the time sent, the item count, the cash and the note on each shop card.

**Fitts's Law and Jakob's Law.** People expect your app to work like the apps that they already use.
→ DO: on a phone, move the owner tabs to a bottom bar with 4 items: Today, Pick, Items, More. Put "Shops and people", the language and "Log out" under "More".
→ DO: make one large green button: "Start packing → Pick list". It locks the orders and opens the pick list in one tap.

**Code:**
- `src/app/owner/page.tsx`: sort shops by status, add the summary card, the "Call" link and the combined button.
- `src/components/owner-tabs.tsx`: show a bottom bar below 720 px, and keep the top tabs on wider screens.
- No database change is necessary for the "Call" link. It uses `User.phone` of the worker of that shop.

### 4.6 Pick list, owner (mockup 6)

**Zeigarnik Effect and Goal-Gradient Effect.**
→ DO: make each item a checklist row with a 26 px tick box. Show "12 of 31 picked" with a progress bar at the top. A ticked row turns grey and gets a line through it.
→ DON'T: show a plain list that your dad must tick on paper.

**Law of Common Region and Proximity.**
→ DO: group the rows under rack headings ("RACK A1"). Put the quantity for each shop in small text under the item name: "S1 2 box · S2 1 box · K 3 box".

**Selective Attention.**
→ DO: the total quantity is the largest text on the row, on the right. Your dad reads only this column while he picks.

**Code:**
- `src/app/owner/pick/page.tsx`: make each item a client `PickRow` with a tick box.
- Keep the ticks on the phone in `localStorage`, under a key with the date. In step 2, the ticks become the delivery record.
- Add short shop codes (S1, S2, K) to `Shop`, or use the first letters of the name.

### 4.7 For all screens

**Aesthetic-Usability Effect.** People trust an app that looks cared for.
→ DO: use the same corner sizes everywhere: 14 px for cards, 10 px for buttons, round for chips. Use the same 3 colours: green for the next step, amber for "wait", red for a problem.

**Jakob's Law.**
→ DO: use WhatsApp-style patterns that workers know: a bottom bar, green for "send", and ticks for "sent".

**Doherty Threshold.**
→ DO: give each button a pressed state (`transform: scale(.97)` for 100 ms) so the tap feels quick on a slow phone.

**Language.**
→ DO: keep the Hindi and English switch on the login screen and in "More". Use the Noto Sans Devanagari font, so Hindi text has the same size as English text.

## 5. Changes in order of importance

| # | Change | Who it helps | Size |
|---|---|---|---|
| 1 | "Copy" card, number badge, dark send bar | Worker, every night | Small |
| 2 | Sent screen (green) and saved-on-phone screen (amber) | Worker | Small |
| 3 | PIN keypad with the phone number kept on the device | Worker | Small |
| 4 | Today screen: missing shops first, "Call", summary card, one "Start packing" button | Dad | Small |
| 5 | Pick list as a checklist with progress | Dad | Medium |
| 6 | Item categories and category chips | Worker | Medium (needs a migration) |
| 7 | Bottom bar for owners on phones | Dad | Small |
| 8 | Pressed states, fonts, corner sizes | Everyone | Small |

Items 1 to 5 can go into one release before the pilot.

## 6. How to test with real people

Do this before the pilot and again after one week.

1. Give the phone to one worker. Say only: "Send tomorrow's order." Do not help.
2. Measure the time from opening the app to the sent screen. The goal is less than 60 seconds with "Copy", and less than 3 minutes for a new order.
3. Write down each place where the worker stops or asks a question. Each stop is a design problem.
4. Do the same with your dad for the morning: open Today, start packing, pick all items.
5. Fix the 3 worst problems, then test again.
