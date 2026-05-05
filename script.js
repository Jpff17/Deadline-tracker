// ─── STATE ────────────────────────────────────────────────────────────────────
var deadlines    = JSON.parse(localStorage.getItem("deadlines")) || [];
var currentView  = "list";
var calendarDate = new Date();
var draggedId    = null;

// ─── INDEXED DB (stores actual file data; localStorage only keeps metadata) ───
var db = null;

function openDB() {
  var req = indexedDB.open("DeadlineTrackerFiles", 1);
  req.onupgradeneeded = function (e) {
    e.target.result.createObjectStore("files", { keyPath: "id" });
  };
  req.onsuccess = function (e) { db = e.target.result; };
  req.onerror   = function ()  { console.warn("IndexedDB unavailable — file attachments disabled."); };
}
openDB();

function storeFile(fileId, file, callback) {
  if (!db) { if (callback) callback(); return; }
  var reader = new FileReader();
  reader.onload = function () {
    var tx = db.transaction("files", "readwrite");
    tx.objectStore("files").put({ id: fileId, name: file.name, type: file.type, data: reader.result });
    tx.oncomplete = function () { if (callback) callback(); };
  };
  reader.readAsArrayBuffer(file);
}

function loadFile(fileId, callback) {
  if (!db) { callback(null); return; }
  var tx  = db.transaction("files", "readonly");
  var req = tx.objectStore("files").get(fileId);
  req.onsuccess = function () { callback(req.result || null); };
}

function removeFileFromDB(fileId) {
  if (!db) return;
  var tx = db.transaction("files", "readwrite");
  tx.objectStore("files").delete(fileId);
}

// ─── MIGRATION: backfill new fields onto old records ──────────────────────────
deadlines = deadlines.map(function (d) {
  return Object.assign(
    { priority: "medium", milestone: false, recurring: null, subtasks: [],
      startDate: null, kanbanStatus: d.done ? "done" : "todo",
      reminders: {}, notes: "", files: [] },
    d
  );
});
saveDeadlines();

// ─── BOOT ─────────────────────────────────────────────────────────────────────
updateModuleFilter();
renderCurrentView();
updateSummary();
checkReminders();
setInterval(checkReminders, 60000);

// =============================================================================
// VIEW SWITCHING
// =============================================================================
function switchView(view) {
  currentView = view;
  document.querySelectorAll(".view-container").forEach(function (el) { el.classList.add("hidden"); });
  document.querySelectorAll(".tab-btn").forEach(function (el) { el.classList.remove("active"); });
  document.getElementById("view-" + view).classList.remove("hidden");
  document.getElementById("tab-" + view).classList.add("active");
  renderCurrentView();
}

function renderCurrentView() {
  updateSummary();
  updateModuleFilter();
  if (currentView === "list")     renderList();
  if (currentView === "calendar") renderCalendar();
  if (currentView === "kanban")   renderKanban();
  if (currentView === "gantt")    renderGantt();
}

// =============================================================================
// FORM HELPERS
// =============================================================================
function toggleExpandedForm() {
  var form = document.getElementById("expandedForm");
  var btn  = document.getElementById("expandBtn");
  var nowVisible = form.classList.toggle("hidden") === false;
  btn.textContent = nowVisible ? "- Less options" : "+ More options";
}

function addSubtaskInput() {
  var container = document.getElementById("subtaskInputs");
  var row = document.createElement("div");
  row.className = "subtask-input-row";
  var inp = document.createElement("input");
  inp.type = "text";
  inp.placeholder = "Subtask description...";
  var del = document.createElement("button");
  del.type = "button";
  del.textContent = "x";
  del.className = "subtask-remove-btn";
  del.onclick = function () { row.remove(); };
  row.appendChild(inp);
  row.appendChild(del);
  container.appendChild(row);
}

function updateFormFilePreview(fileList) {
  var preview = document.getElementById("filePreview");
  if (!fileList || !fileList.length) { preview.innerHTML = ""; return; }
  preview.innerHTML = Array.from(fileList).map(function (f) {
    return '<div class="fp-item">' + fileIcon(f.type) + ' <span>' + escHtml(f.name) + '</span>' +
           ' <span class="fp-size">(' + formatSize(f.size) + ')</span></div>';
  }).join("");
}

// =============================================================================
// FILTERS & MODULE DROPDOWN
// =============================================================================
function getFilteredDeadlines() {
  var search   = document.getElementById("searchFilter").value.toLowerCase();
  var priority = document.getElementById("priorityFilter").value;
  var status   = document.getElementById("statusFilter").value;
  var module   = document.getElementById("moduleFilter").value;
  return deadlines.filter(function (d) {
    var dl = calculateDaysLeft(d.date);
    if (search && !d.task.toLowerCase().includes(search) &&
        !d.module.toLowerCase().includes(search)) return false;
    if (priority !== "all" && d.priority !== priority) return false;
    if (module   !== "all" && d.module   !== module)   return false;
    if (status === "active"  && d.done)              return false;
    if (status === "done"    && !d.done)             return false;
    if (status === "overdue" && (d.done || dl >= 0)) return false;
    return true;
  });
}

function updateModuleFilter() {
  var sel     = document.getElementById("moduleFilter");
  var current = sel.value;
  var modules = [];
  deadlines.forEach(function (d) { if (modules.indexOf(d.module) === -1) modules.push(d.module); });
  modules.sort();
  var opts = '<option value="all">All Modules</option>';
  modules.forEach(function (m) {
    opts += '<option value="' + escHtml(m) + '"' + (m === current ? " selected" : "") + ">" + escHtml(m) + "</option>";
  });
  sel.innerHTML = opts;
}

// =============================================================================
// SUMMARY BAR
// =============================================================================
function updateSummary() {
  var total   = deadlines.length;
  var done    = deadlines.filter(function (d) { return d.done; }).length;
  var overdue = deadlines.filter(function (d) { return !d.done && calculateDaysLeft(d.date) < 0; }).length;
  var urgent  = deadlines.filter(function (d) { var dl = calculateDaysLeft(d.date); return !d.done && dl >= 0 && dl <= 2; }).length;
  var mile    = deadlines.filter(function (d) { return d.milestone; }).length;
  document.getElementById("summaryBar").innerHTML =
    '<div class="sum-item"><span class="sum-num">' + total + '</span><span class="sum-lbl">Total</span></div>' +
    '<div class="sum-item s-done"><span class="sum-num">' + done + '</span><span class="sum-lbl">Done</span></div>' +
    '<div class="sum-item s-over"><span class="sum-num">' + overdue + '</span><span class="sum-lbl">Overdue</span></div>' +
    '<div class="sum-item s-urgent"><span class="sum-num">' + urgent + '</span><span class="sum-lbl">Urgent</span></div>' +
    '<div class="sum-item s-mile"><span class="sum-num">' + mile + '</span><span class="sum-lbl">Milestones</span></div>';
}

// =============================================================================
// TASK CRUD
// =============================================================================
function addDeadline() {
  var module    = document.getElementById("moduleInput").value.trim();
  var task      = document.getElementById("taskInput").value.trim();
  var date      = document.getElementById("dateInput").value;
  var priority  = document.getElementById("priorityInput").value;
  var startDate = document.getElementById("startDateInput").value;
  var recurring = document.getElementById("recurringInput").value;
  var milestone = document.getElementById("milestoneInput").checked;
  var notes     = document.getElementById("notesInput").value.trim();
  var fileInput = document.getElementById("filesInput");

  if (!module || !task || !date) { alert("Please fill in Module, Task, and Due Date."); return; }

  var rows     = document.querySelectorAll("#subtaskInputs .subtask-input-row input");
  var subtasks = [];
  var now      = Date.now();
  rows.forEach(function (inp, i) {
    var t = inp.value.trim();
    if (t) subtasks.push({ id: now + i, title: t, done: false });
  });

  var deadline = {
    id: now + rows.length,
    module: module, task: task, date: date,
    startDate: startDate || null, priority: priority,
    milestone: milestone,
    recurring: recurring === "none" ? null : recurring,
    subtasks: subtasks, done: false, kanbanStatus: "todo",
    reminders: {}, notes: notes, files: []
  };

  // Handle file attachments (async — store files then save)
  var selectedFiles = fileInput ? Array.from(fileInput.files) : [];
  var toProcess = selectedFiles.filter(function (f) { return f.size <= 10 * 1024 * 1024; });
  var tooLarge  = selectedFiles.filter(function (f) { return f.size >  10 * 1024 * 1024; });
  if (tooLarge.length) alert(tooLarge.map(function (f) { return f.name; }).join(", ") + " skipped — files must be under 10 MB each.");

  if (!toProcess.length) {
    deadlines.push(deadline);
    saveDeadlines();
    resetForm();
    renderCurrentView();
    return;
  }

  var done2 = 0;
  toProcess.forEach(function (file, i) {
    var fileId = deadline.id + 1000 + i;
    storeFile(fileId, file, function () {
      deadline.files.push({ id: fileId, name: file.name, type: file.type, size: file.size });
      done2++;
      if (done2 === toProcess.length) {
        deadlines.push(deadline);
        saveDeadlines();
        resetForm();
        renderCurrentView();
      }
    });
  });
}

function resetForm() {
  ["moduleInput","taskInput","dateInput","startDateInput","notesInput"].forEach(function (id) {
    document.getElementById(id).value = "";
  });
  document.getElementById("priorityInput").value  = "medium";
  document.getElementById("recurringInput").value = "none";
  document.getElementById("milestoneInput").checked = false;
  document.getElementById("subtaskInputs").innerHTML = "";
  document.getElementById("filePreview").innerHTML   = "";
  var fi = document.getElementById("filesInput");
  if (fi) fi.value = "";
}

function deleteDeadline(id) {
  var d = deadlines.find(function (d) { return d.id === id; });
  if (d && d.files) d.files.forEach(function (f) { removeFileFromDB(f.id); });
  deadlines = deadlines.filter(function (d) { return d.id !== id; });
  saveDeadlines();
  renderCurrentView();
}

function toggleDone(id) {
  var d = deadlines.find(function (d) { return d.id === id; });
  if (!d) return;
  d.done = !d.done;
  d.kanbanStatus = d.done ? "done" : "todo";
  if (d.done && d.recurring) generateNextRecurring(d);
  saveDeadlines(); renderCurrentView();
}

function toggleSubtask(taskId, subtaskId) {
  var d   = deadlines.find(function (d) { return d.id === taskId; });
  if (!d) return;
  var sub = d.subtasks.find(function (s) { return s.id === subtaskId; });
  if (sub) sub.done = !sub.done;
  var allDone = d.subtasks.length > 0 && d.subtasks.every(function (s) { return s.done; });
  if (allDone && !d.done)  { d.done = true;  d.kanbanStatus = "done"; }
  if (!allDone && d.done)  { d.done = false; d.kanbanStatus = "todo"; }
  saveDeadlines(); renderCurrentView();
}

function setKanbanStatus(id, status) {
  var d = deadlines.find(function (d) { return d.id === id; });
  if (!d) return;
  d.kanbanStatus = status;
  d.done = (status === "done");
  saveDeadlines(); renderCurrentView();
}

// =============================================================================
// NOTES
// =============================================================================
function saveNote(id, text) {
  // Saves note without re-rendering (avoids losing focus on the textarea)
  var d = deadlines.find(function (d) { return d.id === id; });
  if (!d) return;
  d.notes = text;
  saveDeadlines();
}

// =============================================================================
// FILE ATTACHMENTS
// =============================================================================
function attachFilesToDeadline(deadlineId, fileList) {
  var d = deadlines.find(function (d) { return d.id === deadlineId; });
  if (!d || !fileList || !fileList.length) return;
  var files    = Array.from(fileList);
  var toStore  = files.filter(function (f) { return f.size <= 10 * 1024 * 1024; });
  var tooLarge = files.filter(function (f) { return f.size >  10 * 1024 * 1024; });
  if (tooLarge.length) alert(tooLarge.map(function (f) { return f.name; }).join(", ") + " skipped — files must be under 10 MB each.");
  if (!toStore.length) return;

  var processed = 0;
  toStore.forEach(function (file, i) {
    var fileId = Date.now() + i;
    storeFile(fileId, file, function () {
      d.files.push({ id: fileId, name: file.name, type: file.type, size: file.size });
      processed++;
      if (processed === toStore.length) { saveDeadlines(); renderCurrentView(); }
    });
  });
}

function deleteAttachment(deadlineId, fileId) {
  var d = deadlines.find(function (d) { return d.id === deadlineId; });
  if (!d) return;
  d.files = d.files.filter(function (f) { return f.id !== fileId; });
  removeFileFromDB(fileId);
  saveDeadlines(); renderCurrentView();
}

function downloadFile(fileId) {
  loadFile(fileId, function (record) {
    if (!record) { alert("File not found in storage. It may have been cleared by the browser."); return; }
    var blob = new Blob([record.data], { type: record.type || "application/octet-stream" });
    var url  = URL.createObjectURL(blob);
    var a    = document.createElement("a");
    a.href     = url;
    a.download = record.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });
}

function fileIcon(type) {
  if (!type) return "📄";
  if (type.startsWith("image/"))       return "🖼️";
  if (type === "application/pdf")      return "📕";
  if (type.includes("word"))           return "📘";
  if (type.includes("spreadsheet") || type.includes("excel")) return "📗";
  if (type.includes("presentation") || type.includes("powerpoint")) return "📙";
  if (type.startsWith("text/"))        return "📄";
  if (type.startsWith("video/"))       return "🎬";
  if (type.startsWith("audio/"))       return "🎵";
  return "📎";
}

function formatSize(bytes) {
  if (bytes < 1024)       return bytes + " B";
  if (bytes < 1048576)    return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1048576).toFixed(1) + " MB";
}

// =============================================================================
// RECURRING DEADLINES
// =============================================================================
function addInterval(dateStr, recurring) {
  var d = new Date(dateStr + "T00:00:00");
  if (recurring === "daily")   d.setDate(d.getDate() + 1);
  if (recurring === "weekly")  d.setDate(d.getDate() + 7);
  if (recurring === "monthly") d.setMonth(d.getMonth() + 1);
  if (recurring === "yearly")  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().split("T")[0];
}

function generateNextRecurring(original) {
  deadlines.push(Object.assign({}, original, {
    id:           Date.now(),
    done:         false,
    kanbanStatus: "todo",
    reminders:    {},
    notes:        original.notes || "",
    files:        [],   // attachments are not carried over to next recurrence
    subtasks:     original.subtasks.map(function (s) { return Object.assign({}, s, { done: false }); }),
    date:         addInterval(original.date, original.recurring),
    startDate:    original.startDate ? addInterval(original.startDate, original.recurring) : null
  }));
}

// =============================================================================
// DATE HELPERS
// =============================================================================
function calculateDaysLeft(date) {
  var today = new Date(), due = new Date(date + "T00:00:00");
  today.setHours(0, 0, 0, 0); due.setHours(0, 0, 0, 0);
  return Math.ceil((due - today) / 86400000);
}

function formatDate(dateStr) {
  return new Date(dateStr + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

function getUrgency(daysLeft, done) {
  if (done)         return { text: "Completed", cls: "completed" };
  if (daysLeft < 0) return { text: "Overdue",   cls: "overdue" };
  if (daysLeft <= 2) return { text: "Urgent",   cls: "urgent" };
  if (daysLeft <= 7) return { text: "Soon",     cls: "soon" };
  return              { text: "Upcoming",  cls: "later" };
}

function priorityIcon(p) { return { high: "High", medium: "Med", low: "Low" }[p] || "Med"; }

// =============================================================================
// LIST VIEW
// =============================================================================
function renderList() {
  var container = document.getElementById("view-list");
  var items = getFilteredDeadlines().sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
  if (!items.length) { container.innerHTML = '<p class="empty-msg">No deadlines match your filters.</p>'; return; }

  container.innerHTML = items.map(function (d) {
    var dl = calculateDaysLeft(d.date), u = getUrgency(dl, d.done);
    var daysText = d.done ? "Marked as complete"
      : dl < 0  ? Math.abs(dl) + " day(s) overdue"
      : dl === 0 ? "Due today!"
      : dl + " day(s) remaining";

    // Subtasks
    var subtasksHtml = "";
    if (d.subtasks && d.subtasks.length) {
      var dc = d.subtasks.filter(function (s) { return s.done; }).length;
      subtasksHtml = '<div class="subtasks"><p class="field-label">Subtasks (' + dc + "/" + d.subtasks.length + ")</p>" +
        d.subtasks.map(function (s) {
          return '<label class="subtask-row"><input type="checkbox"' + (s.done ? " checked" : "") +
            ' onchange="toggleSubtask(' + d.id + "," + s.id + ')"><span' +
            (s.done ? ' style="text-decoration:line-through;color:#9ca3af"' : "") + ">" + escHtml(s.title) + "</span></label>";
        }).join("") + "</div>";
    }

    // Notes
    var notesHtml = '<div class="notes-section">' +
      '<p class="field-label">Notes</p>' +
      '<textarea class="notes-textarea" onblur="saveNote(' + d.id + ',this.value)" placeholder="Click to add notes...">' +
      escHtml(d.notes || "") + "</textarea></div>";

    // File attachments
    var fileRows = "";
    if (d.files && d.files.length) {
      fileRows = d.files.map(function (f) {
        return '<div class="file-item">' +
          '<span class="file-icon">' + fileIcon(f.type) + "</span>" +
          '<span class="file-name">' + escHtml(f.name) + "</span>" +
          '<span class="file-size">(' + formatSize(f.size) + ")</span>" +
          '<button class="file-dl-btn" onclick="downloadFile(' + f.id + ')">Download</button>' +
          '<button class="file-rm-btn" onclick="deleteAttachment(' + d.id + "," + f.id + ')">x</button>' +
          "</div>";
      }).join("");
    }
    var filesHtml = '<div class="files-section">' +
      (fileRows ? '<p class="field-label">Attachments</p>' + fileRows : "") +
      '<label class="attach-label-btn">' +
        '<input type="file" multiple style="display:none" onchange="attachFilesToDeadline(' + d.id + ',this.files);this.value=\'\'">' +
        '+ Attach files' +
      '</label>' +
      "</div>";

    var startHtml = d.startDate ? "<p><strong>Open From:</strong> " + formatDate(d.startDate) + "</p>" : "";
    var recurBadge = d.recurring ? '<span class="badge rec-badge">Recurring: ' + d.recurring + "</span>" : "";

    return '<div class="deadline ' + u.cls + (d.milestone ? " milestone" : "") + '">' +
      "<h3>" + (d.milestone ? "* " : "") + escHtml(d.task) + "</h3>" +
      '<div class="task-meta">' +
        '<span class="badge mod-badge">' + escHtml(d.module) + "</span>" +
        '<span class="badge pri-badge">' + d.priority + "</span>" +
        recurBadge +
      "</div>" +
      "<p><strong>Due Date:</strong> " + formatDate(d.date) + "</p>" +
      startHtml +
      "<p><strong>Status:</strong> " + u.text + " &nbsp;·&nbsp; <strong>Time Left:</strong> " + daysText + "</p>" +
      subtasksHtml +
      notesHtml +
      filesHtml +
      '<div class="btn-row">' +
        '<button class="done-btn" onclick="toggleDone(' + d.id + ')">' + (d.done ? "Undo" : "Mark Done") + "</button>" +
        '<button class="delete-btn" onclick="deleteDeadline(' + d.id + ')">Delete</button>' +
      "</div></div>";
  }).join("");
}

// =============================================================================
// CALENDAR VIEW
// =============================================================================
function renderCalendar() {
  var container  = document.getElementById("view-calendar");
  var year = calendarDate.getFullYear(), month = calendarDate.getMonth();
  var firstDay   = new Date(year, month, 1).getDay();
  var totalDays  = new Date(year, month + 1, 0).getDate();
  var monthLabel = calendarDate.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  var todayStr   = new Date().toISOString().split("T")[0];
  var byDate = {};
  deadlines.forEach(function (d) { if (!byDate[d.date]) byDate[d.date] = []; byDate[d.date].push(d); });
  var cells = "";
  for (var e = 0; e < firstDay; e++) cells += '<div class="cal-cell empty"></div>';
  for (var day = 1; day <= totalDays; day++) {
    var p = String(month + 1).padStart(2, "0"), dp = String(day).padStart(2, "0");
    var ds = year + "-" + p + "-" + dp, isToday = ds === todayStr, items = byDate[ds] || [];
    var pills = items.map(function (d) {
      var u = getUrgency(calculateDaysLeft(d.date), d.done);
      return '<div class="cal-pill ' + u.cls + '" title="' + escHtml(d.task) + " (" + escHtml(d.module) + ")" +
        (d.files && d.files.length ? " | " + d.files.length + " file(s)" : "") + '">' +
        (d.milestone ? "* " : "") + escHtml(d.task) + "</div>";
    }).join("");
    cells += '<div class="cal-cell' + (isToday ? " today" : "") + '"><div class="cal-day-num">' + day + "</div>" + pills + "</div>";
  }
  container.innerHTML =
    '<div class="cal-nav"><button onclick="calNav(-1)">prev</button><h3>' + monthLabel + "</h3><button onclick=\"calNav(1)\">next</button></div>" +
    '<div class="cal-grid">' +
    '<div class="cal-head">Sun</div><div class="cal-head">Mon</div><div class="cal-head">Tue</div>' +
    '<div class="cal-head">Wed</div><div class="cal-head">Thu</div><div class="cal-head">Fri</div>' +
    '<div class="cal-head">Sat</div>' + cells + "</div>";
}

function calNav(dir) { calendarDate.setMonth(calendarDate.getMonth() + dir); renderCalendar(); }

// =============================================================================
// KANBAN VIEW
// =============================================================================
function renderKanban() {
  var container = document.getElementById("view-kanban");
  var filtered  = getFilteredDeadlines();
  var cols = {
    todo:       { label: "To Do",       tasks: [] },
    inprogress: { label: "In Progress", tasks: [] },
    done:       { label: "Done",        tasks: [] }
  };
  filtered.forEach(function (d) { var k = d.kanbanStatus || "todo"; if (cols[k]) cols[k].tasks.push(d); });
  var colHtml = Object.keys(cols).map(function (key) {
    var col = cols[key];
    var cards = col.tasks.map(function (d) {
      var u = getUrgency(calculateDaysLeft(d.date), d.done);
      var prog = "";
      if (d.subtasks && d.subtasks.length) {
        var pct = Math.round(d.subtasks.filter(function (s) { return s.done; }).length / d.subtasks.length * 100);
        prog = '<div class="progress-bar"><div class="progress-fill" style="width:' + pct + '%"></div></div>';
      }
      var fileBadge = d.files && d.files.length ? '<span class="badge rec-badge">Attach: ' + d.files.length + '</span>' : "";
      return '<div class="kanban-card ' + u.cls + (d.milestone ? " milestone" : "") +
        '" draggable="true" ondragstart="handleDragStart(event,' + d.id + ')">' +
        '<div class="kcard-title">' + (d.milestone ? "* " : "") + escHtml(d.task) + "</div>" +
        '<div class="task-meta"><span class="badge mod-badge">' + escHtml(d.module) + "</span>" +
        '<span class="badge pri-badge">' + d.priority + "</span>" + fileBadge + "</div>" +
        '<div class="kcard-date">Due: ' + formatDate(d.date) + "</div>" + prog +
        '<div class="btn-row">' +
        '<button class="done-btn small-btn" onclick="toggleDone(' + d.id + ')">' + (d.done ? "Undo" : "Done") + "</button>" +
        '<button class="delete-btn small-btn" onclick="deleteDeadline(' + d.id + ')">Remove</button>' +
        "</div></div>";
    }).join("");
    return '<div class="kanban-col" ondragover="event.preventDefault()" ondrop="handleDrop(event,\'' + key + '\')">' +
      '<div class="kanban-col-hdr">' + col.label + ' <span class="kanban-count">' + col.tasks.length + "</span></div>" +
      cards + "</div>";
  }).join("");
  container.innerHTML = '<div class="kanban-board">' + colHtml + "</div>";
}

function handleDragStart(event, id) { draggedId = id; event.dataTransfer.effectAllowed = "move"; }
function handleDrop(event, newStatus) { event.preventDefault(); if (draggedId == null) return; setKanbanStatus(draggedId, newStatus); draggedId = null; }

// =============================================================================
// GANTT VIEW
// =============================================================================
function renderGantt() {
  var container = document.getElementById("view-gantt");
  var items = getFilteredDeadlines().sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
  if (!items.length) { container.innerHTML = '<p class="empty-msg">No tasks to display in Gantt view.</p>'; return; }
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var minDate = new Date(today), maxDate = new Date(today);
  items.forEach(function (d) {
    var s = d.startDate ? new Date(d.startDate + "T00:00:00") : new Date(d.date + "T00:00:00");
    var e = new Date(d.date + "T00:00:00");
    if (s < minDate) minDate = new Date(s);
    if (e > maxDate) maxDate = new Date(e);
  });
  minDate.setDate(minDate.getDate() - 3);
  maxDate.setDate(maxDate.getDate() + 3);
  var PX = 24, LW = 190, RH = 40, HH = 48;
  var totalDays = Math.ceil((maxDate - minDate) / 86400000);
  var svgW = LW + totalDays * PX, svgH = HH + items.length * RH + 10;
  function offOf(ds) { return Math.ceil((new Date(ds + "T00:00:00") - minDate) / 86400000); }
  var ticks = [], cur = new Date(minDate);
  while (cur <= maxDate) {
    if (cur.getDate() === 1) ticks.push({ off: Math.ceil((cur - minDate) / 86400000), lbl: cur.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }) });
    cur.setDate(cur.getDate() + 1);
  }
  var todayX = LW + Math.ceil((today - minDate) / 86400000) * PX;
  var PC = { high: "#dc2626", medium: "#f59e0b", low: "#16a34a" };
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + svgW + '" height="' + svgH + '" style="font-family:Arial,sans-serif;font-size:12px;display:block;">';
  svg += '<rect width="' + svgW + '" height="' + svgH + '" fill="#f9fafb"/>';
  ticks.forEach(function (t) {
    var x = LW + t.off * PX;
    svg += '<line x1="' + x + '" y1="0" x2="' + x + '" y2="' + svgH + '" stroke="#e5e7eb" stroke-width="1"/>';
    svg += '<text x="' + (x + 3) + '" y="14" fill="#94a3b8" font-size="10">' + t.lbl + "</text>";
  });
  svg += '<line x1="' + todayX + '" y1="0" x2="' + todayX + '" y2="' + svgH + '" stroke="#ef4444" stroke-width="2" stroke-dasharray="5"/>';
  svg += '<text x="' + (todayX + 3) + '" y="30" fill="#ef4444" font-size="11" font-weight="bold">Today</text>';
  items.forEach(function (task, i) {
    var y = HH + i * RH;
    var sOff = task.startDate ? Math.max(0, offOf(task.startDate)) : offOf(task.date);
    var eOff = offOf(task.date);
    var barX = LW + sOff * PX, barW = Math.max(PX, (eOff - sOff) * PX);
    var fill = task.done ? "#9ca3af" : (PC[task.priority] || "#f59e0b");
    var lbl = task.task.length > 25 ? task.task.slice(0, 23) + "..." : task.task;
    svg += '<rect x="0" y="' + y + '" width="' + svgW + '" height="' + RH + '" fill="' + (i % 2 === 0 ? "#fff" : "#f3f4f6") + '"/>';
    svg += '<text x="8" y="' + (y + RH / 2 + 4) + '" fill="#1e293b" font-size="12">' + (task.milestone ? "* " : "") + escHtml(lbl) + "</text>";
    if (task.startDate && eOff > sOff) {
      svg += '<rect x="' + (LW + sOff * PX) + '" y="' + (y + RH / 2 - 3) + '" width="' + ((eOff - sOff) * PX) + '" height="6" rx="3" fill="' + fill + '" opacity="0.2"/>';
    }
    svg += '<rect x="' + barX + '" y="' + (y + 10) + '" width="' + barW + '" height="' + (RH - 20) + '" rx="5" fill="' + fill + '" opacity="' + (task.done ? "0.45" : "0.85") + '"/>';
    if (barW > 50) svg += '<text x="' + (barX + 6) + '" y="' + (y + RH / 2 + 4) + '" fill="white" font-size="10">' + escHtml(task.module) + "</text>";
    if (task.files && task.files.length) {
      svg += '<text x="' + (LW + eOff * PX + 4) + '" y="' + (y + RH / 2 + 4) + '" fill="#6b7280" font-size="10">clip:' + task.files.length + "</text>";
    }
  });
  svg += "</svg>";
  container.innerHTML = '<div class="gantt-scroll">' + svg + "</div>";
}

// =============================================================================
// BROWSER NOTIFICATIONS
// =============================================================================
function checkReminders() {
  if (!("Notification" in window)) return;
  if (Notification.permission === "default") Notification.requestPermission();
  var changed = false;
  deadlines.forEach(function (d) {
    if (d.done) return;
    var dl = calculateDaysLeft(d.date);
    [7, 1, 0].forEach(function (m) {
      var key = m + "d";
      if (dl === m && !d.reminders[key]) {
        d.reminders[key] = true; changed = true;
        if (Notification.permission === "granted") {
          var msg = dl === 0 ? '"' + d.task + '" is due TODAY!' : '"' + d.task + '" is due in ' + dl + " day(s).";
          new Notification("Deadline Reminder", { body: msg });
        }
      }
    });
    if (dl < 0 && !d.reminders["overdue"]) {
      d.reminders["overdue"] = true; changed = true;
      if (Notification.permission === "granted")
        new Notification("Overdue Deadline", { body: '"' + d.task + '" is ' + Math.abs(dl) + " day(s) overdue!" });
    }
  });
  if (changed) saveDeadlines();
}

// =============================================================================
// UTILITIES
// =============================================================================
function escHtml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function saveDeadlines() { localStorage.setItem("deadlines", JSON.stringify(deadlines)); }
