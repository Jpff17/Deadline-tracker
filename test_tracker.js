// ─── UNIT TESTS FOR STUDENT DEADLINE TRACKER ─────────────────────────────────
// Runs in Node.js — tests all pure logic functions extracted from script.js

var passed = 0;
var failed = 0;
var results = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    results.push({ status: "PASS", name: name });
  } catch (e) {
    failed++;
    results.push({ status: "FAIL", name: name, error: e.message });
  }
}

function assert(condition, msg) {
  if (!condition) throw new Error(msg || "Assertion failed");
}

function assertEqual(a, b, msg) {
  if (a !== b) throw new Error((msg || "Expected equality") + " | got: " + JSON.stringify(a) + " expected: " + JSON.stringify(b));
}

// ─── FUNCTION COPIES (extracted from script.js) ───────────────────────────────

function escHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function calculateDaysLeft(date) {
  var today = new Date();
  today.setHours(0, 0, 0, 0);
  var due = new Date(date + "T00:00:00");
  return Math.ceil((due - today) / 86400000);
}

function formatDate(dateStr) {
  var d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function getUrgency(daysLeft, done) {
  if (done)          return "completed";
  if (daysLeft < 0)  return "overdue";
  if (daysLeft <= 2) return "urgent";
  if (daysLeft <= 7) return "soon";
  return "later";
}

function addInterval(dateStr, recurring) {
  var d = new Date(dateStr + "T00:00:00");
  if (recurring === "daily")   d.setDate(d.getDate() + 1);
  if (recurring === "weekly")  d.setDate(d.getDate() + 7);
  if (recurring === "monthly") d.setMonth(d.getMonth() + 1);
  if (recurring === "yearly")  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

function formatSize(bytes) {
  if (bytes < 1024)        return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function priorityIcon(p) { return { high: "High", medium: "Med", low: "Low" }[p] || "Med"; }

function fileIcon(type) {
  if (!type) return "📄";
  if (type.startsWith("image/"))       return "🖼";
  if (type === "application/pdf")      return "📕";
  if (type.startsWith("video/"))       return "🎬";
  if (type.startsWith("audio/"))       return "🎵";
  if (type.includes("zip") || type.includes("rar") || type.includes("7z")) return "📦";
  if (type.includes("word") || type.includes("document")) return "📝";
  if (type.includes("sheet") || type.includes("excel"))   return "📊";
  if (type.startsWith("text/"))        return "📃";
  return "📄";
}

// ─── TESTS ────────────────────────────────────────────────────────────────────

// escHtml
test("escHtml: escapes ampersand", function () {
  assertEqual(escHtml("A & B"), "A &amp; B");
});
test("escHtml: escapes less-than", function () {
  assertEqual(escHtml("<script>"), "&lt;script&gt;");
});
test("escHtml: escapes quotes", function () {
  assertEqual(escHtml('"hello"'), "&quot;hello&quot;");
});
test("escHtml: escapes single quotes", function () {
  assertEqual(escHtml("it's"), "it&#39;s");
});
test("escHtml: normal text unchanged", function () {
  assertEqual(escHtml("Hello World"), "Hello World");
});
test("escHtml: handles numbers", function () {
  assertEqual(escHtml(42), "42");
});

// calculateDaysLeft
test("calculateDaysLeft: today returns 0", function () {
  var today = new Date().toISOString().slice(0, 10);
  assertEqual(calculateDaysLeft(today), 0);
});
test("calculateDaysLeft: tomorrow returns 1", function () {
  var d = new Date(); d.setDate(d.getDate() + 1);
  var tomorrow = d.toISOString().slice(0, 10);
  assertEqual(calculateDaysLeft(tomorrow), 1);
});
test("calculateDaysLeft: yesterday returns -1", function () {
  var d = new Date(); d.setDate(d.getDate() - 1);
  var yesterday = d.toISOString().slice(0, 10);
  assertEqual(calculateDaysLeft(yesterday), -1);
});
test("calculateDaysLeft: 7 days from now returns 7", function () {
  var d = new Date(); d.setDate(d.getDate() + 7);
  var week = d.toISOString().slice(0, 10);
  assertEqual(calculateDaysLeft(week), 7);
});

// getUrgency
test("getUrgency: done task is completed", function () {
  assertEqual(getUrgency(5, true), "completed");
});
test("getUrgency: negative days = overdue", function () {
  assertEqual(getUrgency(-1, false), "overdue");
});
test("getUrgency: 0 days = urgent", function () {
  assertEqual(getUrgency(0, false), "urgent");
});
test("getUrgency: 2 days = urgent", function () {
  assertEqual(getUrgency(2, false), "urgent");
});
test("getUrgency: 3 days = soon", function () {
  assertEqual(getUrgency(3, false), "soon");
});
test("getUrgency: 7 days = soon", function () {
  assertEqual(getUrgency(7, false), "soon");
});
test("getUrgency: 8 days = later", function () {
  assertEqual(getUrgency(8, false), "later");
});
test("getUrgency: done overrides urgency", function () {
  assertEqual(getUrgency(-10, true), "completed");
});

// addInterval
test("addInterval: daily adds 1 day", function () {
  assertEqual(addInterval("2026-05-05", "daily"), "2026-05-06");
});
test("addInterval: weekly adds 7 days", function () {
  assertEqual(addInterval("2026-05-05", "weekly"), "2026-05-12");
});
test("addInterval: monthly advances month", function () {
  assertEqual(addInterval("2026-05-05", "monthly"), "2026-06-05");
});
test("addInterval: yearly advances year", function () {
  assertEqual(addInterval("2026-05-05", "yearly"), "2027-05-05");
});
test("addInterval: end of month daily", function () {
  assertEqual(addInterval("2026-01-31", "daily"), "2026-02-01");
});
test("addInterval: end of month weekly", function () {
  assertEqual(addInterval("2026-01-28", "weekly"), "2026-02-04");
});

// formatSize
test("formatSize: bytes under 1KB", function () {
  assertEqual(formatSize(512), "512 B");
});
test("formatSize: exactly 1KB", function () {
  assertEqual(formatSize(1024), "1.0 KB");
});
test("formatSize: kilobytes", function () {
  assertEqual(formatSize(2048), "2.0 KB");
});
test("formatSize: megabytes", function () {
  assertEqual(formatSize(1048576), "1.0 MB");
});
test("formatSize: partial MB", function () {
  assertEqual(formatSize(1572864), "1.5 MB");
});

// priorityIcon
test("priorityIcon: high", function () { assertEqual(priorityIcon("high"), "High"); });
test("priorityIcon: medium", function () { assertEqual(priorityIcon("medium"), "Med"); });
test("priorityIcon: low", function () { assertEqual(priorityIcon("low"), "Low"); });
test("priorityIcon: unknown defaults to Med", function () { assertEqual(priorityIcon("extreme"), "Med"); });

// fileIcon
test("fileIcon: image type", function () { assertEqual(fileIcon("image/png"), "🖼"); });
test("fileIcon: pdf type", function () { assertEqual(fileIcon("application/pdf"), "📕"); });
test("fileIcon: video type", function () { assertEqual(fileIcon("video/mp4"), "🎬"); });
test("fileIcon: audio type", function () { assertEqual(fileIcon("audio/mpeg"), "🎵"); });
test("fileIcon: zip type", function () { assertEqual(fileIcon("application/zip"), "📦"); });
test("fileIcon: word doc", function () { assertEqual(fileIcon("application/msword"), "📝"); });
test("fileIcon: excel sheet", function () { assertEqual(fileIcon("application/vnd.ms-excel"), "📊"); });
test("fileIcon: plain text", function () { assertEqual(fileIcon("text/plain"), "📃"); });
test("fileIcon: unknown type", function () { assertEqual(fileIcon("application/octet-stream"), "📄"); });
test("fileIcon: null/undefined", function () { assertEqual(fileIcon(null), "📄"); });

// formatDate (locale-based, just check it returns a string with a year)
test("formatDate: returns a string containing the year", function () {
  var result = formatDate("2026-05-10");
  assert(typeof result === "string" && result.includes("2026"), "Expected year 2026 in: " + result);
});
test("formatDate: contains a day number", function () {
  var result = formatDate("2026-05-10");
  assert(result.includes("10"), "Expected day 10 in: " + result);
});

// ─── PRINT RESULTS ────────────────────────────────────────────────────────────
console.log("\n==============================================");
console.log("  STUDENT DEADLINE TRACKER — TEST RESULTS");
console.log("==============================================");

results.forEach(function (r) {
  var icon = r.status === "PASS" ? "✓" : "✗";
  var line = icon + " [" + r.status + "] " + r.name;
  if (r.error) line += "\n       ERROR: " + r.error;
  console.log(line);
});

console.log("\n----------------------------------------------");
console.log("  PASSED: " + passed + " / " + (passed + failed));
console.log("  FAILED: " + failed + " / " + (passed + failed));
console.log("==============================================\n");

process.exit(failed > 0 ? 1 : 0);
