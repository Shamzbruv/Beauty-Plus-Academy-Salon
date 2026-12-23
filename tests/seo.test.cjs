const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { spawn, spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, ".."),
  read = (f) => fs.readFileSync(path.join(root, f), "utf8"),
  site = "https://beautyplusacademyandsalon.com/",
  pages = ["index", "salon", "book", "enroll", "register", "shop", "events"];

test("every public page is ready for search engines", () => {
  const sitemap = read("sitemap.xml"),
    titles = new Set();
  for (const page of pages) {
    const html = read(page + ".html"),
      head = html.slice(0, html.indexOf("</head>")),
      url = page === "index" ? site : site + page + ".html",
      title = head.match(/<title>(.*?)<\/title>/)[1],
      description = head.match(/name="description" content="([^"]*)"/)[1];
    titles.add(title);
    assert(description.length > 90 && description.length < 185, page + " description");
    assert(head.includes(`<link rel="canonical" href="${url}">`), page + " canonical");
    assert(sitemap.includes(`<loc>${url}</loc>`), page + " in sitemap");
    assert.equal(html.match(/<h1[\s>]/g)?.length, 1, page + " has one main heading");
    // Jotform blocks search engines, so icons and previews must be our own files.
    assert(!head.includes("jotform"), page + " icon and preview are self-hosted");
    for (const [, file] of head.matchAll(/rel="(?:apple-touch-)?icon"[^>]*href="\/([^"]+)"/g))
      assert(fs.existsSync(path.join(root, file)), file);
    const data = JSON.parse(head.match(/ld\+json">(.*?)<\/script>/s)[1]);
    assert(data["@graph"].length, page + " business details");
  }
  assert.equal(titles.size, pages.length, "Titles are all different");
});

test("missing pages and duplicate addresses are answered correctly", { skip: spawnSync("php", ["-v"]).status !== 0 }, async () => {
  const port = 20000 + (process.pid % 20000),
    php = spawn("php", ["-S", "127.0.0.1:" + port, "-t", root], { stdio: "ignore" });
  const http = require("node:http");
  const get = (url, headers = {}) =>
    new Promise((resolve, reject) =>
      http.get({ port, host: "127.0.0.1", path: url, headers }, (r) => {
        let body = "";
        r.on("data", (d) => (body += d)).on("end", () => resolve({ status: r.statusCode, to: r.headers.location, type: r.headers["content-type"], body }));
      }).on("error", reject),
    );
  try {
    for (let i = 0; i < 50; i++) {
      try { await get("/robots.txt"); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
    }
    assert.equal((await get("/?x=1")).status, 200);
    assert.match((await get("/admin/")).body, /Owner Studio/);
    assert.equal((await get("/not-a-page")).status, 404);
    assert.deepEqual((({ status, to }) => [status, to])(await get("/salon?a=1")), [301, "/salon.html?a=1"]);
    assert.deepEqual((({ status, to }) => [status, to])(await get("/", { Host: "www.beautyplusacademyandsalon.com" })), [301, site]);
    assert.doesNotMatch((await get("/favicon.ico")).type, /html/);
  } finally {
    php.kill();
  }
});
