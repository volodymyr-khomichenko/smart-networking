# Smart Networking

The networking app for fast offline link sharing. Online, sharing a link takes one click — offline it falls apart. Smart Networking keeps every link you own in one place, each one a QR code with one-tap copy.

**Live demo:** https://smart-networking.khomichenko.com

🚀 **Launched on [Product Hunt](https://www.producthunt.com/products/smart-networking)** — feedback welcome!

## The Problem

It's not just conferences. It's every "oh, send me that link" moment:

- You meet someone new — a meetup, a party, a random street conversation. Not everyone is on LinkedIn, so contact exchange turns into app-juggling.
- You mention your book, your latest article, your podcast, your product launch — and promise to "send the link later." You won't. Neither will they ask twice.
- You keep dozens of profiles across platforms, and the one you need is never the one you can find quickly.

## The Solution — two jobs, one page

**1. Swap contacts in seconds, anywhere.** Ask "where are you?" and show the right QR — LinkedIn for business, Instagram or TikTok for everyone else. They scan, you're connected.

**2. Your offline vault for every link you own.** Your products, your projects, your contacts — one organized place. Someone says "send me that"? Don't send it. Show it, they scan it — or copy the link into any chat with one tap.

## Features

- **QR code for every link** — tap a card, show a large scannable code.
- **One-tap copy** — every link is also a text link; copy it into any chat instantly, or tap it to open.
- **Quick add** — the "+" button in the header adds a new card in seconds: a link, an email, or a phone number, with an icon (auto-detected, or pick your own) and a short description. New cards appear at the top of the list.
- **Swipe to manage** — swipe a card right to archive it, left to edit it on the spot. Archived cards wait under a quiet strip at the bottom until you restore them; deleting is deliberately kept in the full editor only, so nothing is lost by accident.
- **Native share** — send any link through your phone's share sheet.
- **Pinned favorites** — up to 5 links always on top; re-pin in two taps as your context changes.
- **Tabs** — organize links into Business / Personal / Hobby (rename them however you like).
- **Built-in editor** — create your profile, then use Edit to customize it or export a backup. It stays on this device. Google sign-in is optional and syncs the card across your devices.
- **30 icons** — brands plus generic glyphs for any custom link.
- **A real app feel, no App Store** — installs on iOS & Android straight from the browser: home screen icon, full-screen, always up to date.
- **Works offline** — QR codes are generated on-device, so everything scans even with zero connection.
- **Optional Google sign-in** — without it, the card stays in this browser. With it, the same card syncs across your devices. You can delete the cloud copy at any time.
- **Privacy-friendly analytics** — cookieless Vercel Web Analytics: no cookies, no personal identifiers, no consent banner needed. In line with the product's privacy-first design.

## Try It

1. Tap **Explore Demo** to try QR codes, favorites, and categories with fictional links.
2. Tap **Create My Profile**, enter your name, and submit.
3. Tap **Add Your First Link** to add a link, email, or phone number.
4. Open **Edit** to change your profile or use **Export all profiles** to back it up.
5. Add the page to your home screen for the full app experience.

## Run Your Own

```bash
git clone https://github.com/volodymyr-khomichenko/smart-networking
cd smart-networking
npm install
npm run dev
```

To host your own instance:

1. Push the repository to GitHub.
2. Import it at [vercel.com/new](https://vercel.com/new) — Next.js is detected automatically.
3. Every `git push` redeploys the site.
4. Optional: enable Web Analytics in your Vercel project dashboard (cookieless, free tier available).

## Tech Stack

Next.js (App Router) · React · TypeScript · Tailwind CSS v4 · qrcode.react · Vercel

## About

A small AI-assisted side project built by a marketing leader to solve a real everyday problem.

Created by [Volodymyr Khomichenko](https://khomichenko.com/) — Tech B2B Marketing Strategist & Author.

## License

[MIT](LICENSE) — free to use and fork; the copyright notice must be kept in all copies.
