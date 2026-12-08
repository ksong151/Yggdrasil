// pnpm screenshots: capture Catalog's key pages (fixture org) into docs/alpha/.
// Signs in with the dev login, so `pnpm dev` must run with AUTH_DEV_MODE=1 and
// without GitHub sign-in, which turns the dev login off:
//   AUTH_GITHUB_ID= AUTH_GITHUB_SECRET= pnpm dev   (see docs/alpha/RUN_LOCALLY.md)
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer, { type Page } from "puppeteer";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
// SCREENSHOTS_DIR lets CI write somewhere other than the committed docs/alpha/.
const OUT_DIR = process.env.SCREENSHOTS_DIR
  ? path.resolve(process.env.SCREENSHOTS_DIR)
  : path.join(path.dirname(fileURLToPath(import.meta.url)), "../docs/alpha");
const VIEWPORT = { width: 1440, height: 900 };

interface Shot {
  file: string;
  path: string;
  /** Text that proves real fixture data rendered. */
  expectText: string[];
  /** CSS selector that must match at least `minCount` elements. */
  expectSelector?: { selector: string; minCount: number };
  signedIn: boolean;
}

/** The shot list, used by this script and listed in RUN_LOCALLY.md. */
export const SHOTS: Shot[] = [
  {
    file: "01-sign-in.png",
    path: "/signin",
    // "Dev login" covers both notes (with and without GitHub sign-in configured).
    expectText: ["Dev login", "Sign in as Demo User"],
    signedIn: false,
  },
  {
    file: "02-catalog-search.png",
    path: "/orgs/acme?q=api",
    expectText: ["3 services", "api-client", "checkout-api", "recommendations"],
    signedIn: true,
  },
  {
    file: "03-service-page.png",
    path: "/services/acme.admin-console",
    expectText: [
      "Who to contact",
      "@acme/internal-tools",
      "ui-kit",
      "api-client",
      "Admin console runbook",
    ],
    signedIn: true,
  },
  {
    file: "04-graph-focus.png",
    path: "/orgs/acme/graph?focus=acme.ui-kit&depth=2",
    expectText: ["ui-kit", "storefront-web", "Open service page"],
    expectSelector: { selector: ".react-flow__node", minCount: 5 },
    signedIn: true,
  },
  {
    file: "05-graph-org.png",
    path: "/orgs/acme/graph",
    expectText: ["15 services · 11 internal dependencies"],
    expectSelector: { selector: ".react-flow__edge", minCount: 11 },
    signedIn: true,
  },
];

const ERROR_TEXT = [
  "Unhandled Runtime Error",
  "Application error",
  "Internal Server Error",
  "No services match",
  "Couldn't load",
  "Search failed",
];

async function bodyText(page: Page): Promise<string> {
  return page.evaluate(() => document.body.innerText);
}

async function capture(page: Page, shot: Shot): Promise<void> {
  const res = await page.goto(`${BASE_URL}${shot.path}`, { waitUntil: "networkidle0" });
  if (!res || res.status() >= 400) throw new Error(`${shot.path}: HTTP ${res?.status()}`);
  await page.waitForFunction(
    (texts: string[]) => texts.every((t) => document.body.innerText.includes(t)),
    { timeout: 15_000 },
    shot.expectText,
  );
  if (shot.expectSelector) {
    const { selector, minCount } = shot.expectSelector;
    await page.waitForFunction(
      (sel: string, n: number) => document.querySelectorAll(sel).length >= n,
      { timeout: 15_000 },
      selector,
      minCount,
    );
    // Wait until React Flow has fitted the view (its viewport transform stops changing).
    await page.waitForFunction(
      () => {
        const w = window as unknown as { __lastTransform?: string };
        const t = document.querySelector(".react-flow__viewport")?.getAttribute("style") ?? "";
        const settled = t !== "" && t === w.__lastTransform;
        w.__lastTransform = t;
        return settled;
      },
      { polling: 200, timeout: 10_000 },
    );
  }
  const text = await bodyText(page);
  const error = ERROR_TEXT.find((t) => text.includes(t));
  if (error) throw new Error(`${shot.path}: page shows "${error}"`);
  if (await page.$("nextjs-portal [data-nextjs-dialog]"))
    throw new Error(`${shot.path}: error overlay`);
  await page.screenshot({ path: path.join(OUT_DIR, shot.file) as `${string}.png` });
  console.info(`  ✓ ${shot.file}  (${shot.path})`);
}

/** Capture a shot; on failure, save what the page showed as FAILED-<file> before rethrowing. */
async function captureOrSave(page: Page, shot: Shot): Promise<void> {
  try {
    await capture(page, shot);
  } catch (err) {
    await page
      .screenshot({ path: path.join(OUT_DIR, `FAILED-${shot.file}`) as `${string}.png` })
      .catch(() => undefined);
    throw err;
  }
}

async function signIn(page: Page): Promise<void> {
  await page.goto(`${BASE_URL}/signin`, { waitUntil: "networkidle0" });
  if (!(await page.$("[data-testid=dev-login]"))) {
    throw new Error(
      "No dev login on /signin. Run the app with AUTH_DEV_MODE=1 and without GitHub sign-in: " +
        "AUTH_GITHUB_ID= AUTH_GITHUB_SECRET= pnpm dev",
    );
  }
  await page.click("[data-testid=dev-login]");
  // The sign-in action redirects to "/", which then redirects to the user's org.
  await page
    .waitForFunction(() => location.pathname.startsWith("/orgs/"), { timeout: 15_000 })
    .catch(() => undefined);
  if (!page.url().includes("/orgs/")) throw new Error(`dev login failed; landed on ${page.url()}`);
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  const browser = await puppeteer.launch({ args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.setViewport(VIEWPORT);
    console.info(`Capturing ${SHOTS.length} screenshots from ${BASE_URL} into ${OUT_DIR}`);
    for (const shot of SHOTS.filter((s) => !s.signedIn)) await captureOrSave(page, shot);
    await signIn(page);
    for (const shot of SHOTS.filter((s) => s.signedIn)) await captureOrSave(page, shot);
  } finally {
    await browser.close();
  }
}

main().catch((err: unknown) => {
  console.error(`Screenshots failed: ${(err as Error).message}`);
  process.exitCode = 1;
});
