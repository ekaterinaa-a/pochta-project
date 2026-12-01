// Модуль документов (Айшат): ярлыки, накладная ф.23а, печать, история.
// Использует из других модулей: shipments, saveData() (data.js), getElement() (scan.js)
const DOCUMENTS_KEY = "postalDocuments";
const CONTAINERS_KEY = "postalContainers";
const DEPARTMENT_NAME = "Отделение почтовой связи № 1 (учебный)";
const CLOSED_STATUSES = ["closed", "label_printed"];
const LABEL_PRINTED_STATUS = "label_printed";
const DOCS_FORMED_SHIPMENT_STATUS = "Документы сформированы";
const CONTAINER_KIND_NAMES = { bag: "Мешок", box: "Коробка", pallet: "Паллет", roll: "Рулон" };
const CONTENT_KIND_NAMES = { letters: "Письма", parcels: "Посылки", mixed: "Смешанное", docs: "Документы" };

let documents = loadDocuments();
let currentFilters = {};

function escapeHtml(value) {
    return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
}

function orDash(value) {
    return value === null || value === undefined || String(value).trim() === "" ? "—" : String(value);
}

function pad2(n) { return String(n).padStart(2, "0"); }

function todayString() {
    const d = new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}

function formatDateRu(iso) {
    if (!iso) return "—";
    const parts = iso.split("-");
    return parts.length === 3 ? parts[2] + "." + parts[1] + "." + parts[0] : iso;
}

function showDocMessage(text, type) {
    const box = getElement("docMessage");
    if (!box) return;
    box.textContent = text;
    box.className = "message";
    if (type) box.classList.add(type);
}

function loadDocuments() {
    try {
        const saved = localStorage.getItem(DOCUMENTS_KEY);
        if (saved) return JSON.parse(saved);
    } catch (error) {
        console.warn("Не удалось загрузить документы:", error);
    }
    return [];
}

function saveDocuments() {
    try {
        localStorage.setItem(DOCUMENTS_KEY, JSON.stringify(documents));
        return true;
    } catch (error) {
        console.error("Не удалось сохранить документы:", error);
        showDocMessage("Не удалось сохранить документы в браузере.", "error");
        return false;
    }
}

// Ёмкости ведёт модуль Оли — читаем всегда свежий список.
function getAllContainers() {
    if (Array.isArray(window.containers)) return window.containers;
    try {
        const saved = localStorage.getItem(CONTAINERS_KEY);
        if (saved) return JSON.parse(saved);
    } catch (error) {
        console.warn("Не удалось загрузить ёмкости:", error);
    }
    return [];
}

function findContainer(containerId) {
    return getAllContainers().find(function (c) { return c.id === containerId; }) || null;
}

function updateContainer(containerId, patch) {
    const list = getAllContainers();
    const container = list.find(function (c) { return c.id === containerId; });
    if (!container) return false;
    Object.assign(container, patch);
    try {
        localStorage.setItem(CONTAINERS_KEY, JSON.stringify(list));
    } catch (error) {
        console.error("Не удалось сохранить ёмкость:", error);
    }
    return true;
}

function isClosed(container) { return CLOSED_STATUSES.indexOf(container.status) !== -1; }
function containerCode(container) { return container.code || container.id; }
function containerKindName(c) { return CONTAINER_KIND_NAMES[c.kind] || orDash(c.kind); }
function contentKindName(c) { return CONTENT_KIND_NAMES[c.contentKind] || orDash(c.contentKind); }

function getContainerWeightG(container) {
    if (typeof container.weightG === "number") return container.weightG;
    if (typeof shipments === "undefined") return null;
    const ids = container.shipmentIds || [];
    if (ids.length === 0) return null;
    const items = ids.map(function (id) {
        return shipments.find(function (s) { return s.id === id; });
    });
    if (items.some(function (s) { return !s || typeof s.weightG !== "number"; })) return null;
    return items.reduce(function (sum, s) { return sum + s.weightG; }, 0);
}

function formatWeightG(grams) {
    if (typeof grams !== "number") return "—";
    return (grams / 1000).toFixed(3).replace(/\.?0+$/, "") + " кг";
}

// ---------- Печатные формы ----------
function buildLabelHtml(data) {
    const row = function (name, value) {
        return "<tr><th>" + escapeHtml(name) + "</th><td>" + escapeHtml(orDash(value)) + "</td></tr>";
    };
    return '<div class="label-sheet">' +
        "<h2>Ярлык ёмкости</h2>" +
        '<table class="label-table">' +
        row("Номер ёмкости", data.containerCode) +
        row("Направление", data.directionName) +
        row("Вид вложения", data.contentKind) +
        row("Вид ёмкости", data.containerKind) +
        row("Модель тары", data.tareModel) +
        row("Номер тары", data.tareNumber) +
        row("Номер пломбы", data.sealNumber) +
        row("Вес", data.weight) +
        "</table>" +
        '<div class="barcode-block"><div class="barcode-caption">Штрихкод</div>' +
        '<div class="barcode-text">' + escapeHtml(orDash(data.containerCode)) + "</div></div>" +
        "</div>";
}

function buildInvoiceHtml(data) {
    const rowsHtml = data.rows.map(function (r) {
        return "<tr><td>" + escapeHtml(r.code) + "</td><td>" + escapeHtml(r.directionName) +
            "</td><td>" + r.shipmentsCount + "</td><td>" + escapeHtml(r.weightText) + "</td></tr>";
    }).join("");

    const weightNote = data.missingWeightCount > 0
        ? '<p class="note">Вес не указан для ёмкостей: ' + data.missingWeightCount +
          ". В общий вес они не включены.</p>"
        : "";

    return '<div class="invoice-sheet">' +
        "<h2>Накладная ф.23а</h2>" +
        '<table class="meta-table">' +
        "<tr><th>Номер накладной</th><td>" + escapeHtml(data.invoiceNumber) + "</td>" +
        "<th>Дата</th><td>" + formatDateRu(data.date) + "</td></tr>" +
        '<tr><th>Отделение</th><td colspan="3">' + escapeHtml(data.department) + "</td></tr>" +
        "<tr><th>Количество ёмкостей</th><td>" + data.containersCount + "</td>" +
        "<th>Количество отправлений</th><td>" + data.shipmentsCount + "</td></tr>" +
        '<tr><th>Направления</th><td colspan="3">' + escapeHtml(orDash(data.directions)) + "</td></tr>" +
        '<tr><th>Общий вес</th><td colspan="3">' + escapeHtml(data.totalWeightText) + "</td></tr>" +
        "</table>" +
        '<table class="rows-table"><thead><tr><th>Ёмкость</th><th>Направление</th>' +
        "<th>Отправлений</th><th>Вес</th></tr></thead><tbody>" + rowsHtml + "</tbody></table>" +
        weightNote +
        "</div>";
}

function renderPrintArea(doc) {
    let area = document.getElementById("printArea");
    if (!area) {
        area = document.createElement("div");
        area.id = "printArea";
        document.body.appendChild(area);
    }
    area.innerHTML = doc.type === "label" ? buildLabelHtml(doc.data) : buildInvoiceHtml(doc.data);
}

// ---------- Ярлык ----------
function buildLabelData(container) {
    return {
        containerId: container.id,
        containerCode: containerCode(container),
        directionName: orDash(container.direction),
        directionNames: [container.direction || ""],
        contentKind: contentKindName(container),
        containerKind: containerKindName(container),
        tareModel: container.model,
        tareNumber: container.tareNumber,
        sealNumber: container.sealNumber,
        weight: formatWeightG(getContainerWeightG(container)),
        shipmentsCount: (container.shipmentIds || []).length
    };
}

function createLabel(containerId) {
    if (!containerId) return { error: "Выберите ёмкость для ярлыка." };
    const container = findContainer(containerId);
    if (!container) return { error: "Ёмкость не найдена." };
    if (container.status === "reopened") {
        return { error: "Ёмкость переоткрыта. Закройте её, прежде чем печатать ярлык." };
    }
    if (!isClosed(container)) return { error: "Ярлык можно сформировать только для закрытой ёмкости." };
    if (!container.shipmentIds || container.shipmentIds.length === 0) {
        return { error: "В ёмкости нет отправлений. Ярлык не формируется." };
    }

    const existing = documents.find(function (d) {
        return d.type === "label" && d.data.containerId === container.id;
    });
    const isStale = existing && container.closedAt &&
        Date.parse(existing.createdAt) < Date.parse(container.closedAt);
    if (existing && !isStale) return { doc: existing, existing: true };

    const doc = {
        id: "DOC-L-" + Date.now(),
        type: "label",
        title: "Ярлык ёмкости № " + containerCode(container),
        createdAt: new Date().toISOString(),
        createdDate: todayString(),
        printCount: 0,
        data: buildLabelData(container)
    };
    documents.push(doc);
    if (!saveDocuments()) return { error: "Ярлык не сохранён." };
    return { doc: doc };
}

// ---------- Накладная ф.23а ----------
function getInvoicedContainerIds() {
    const ids = [];
    documents.forEach(function (d) {
        if (d.type === "invoice" && Array.isArray(d.data.containerIds)) {
            d.data.containerIds.forEach(function (id) { ids.push(id); });
        }
    });
    return ids;
}

function getContainersToInvoice() {
    const invoiced = getInvoicedContainerIds();
    return getAllContainers().filter(function (c) {
        return isClosed(c) && invoiced.indexOf(c.id) === -1;
    });
}

function makeInvoiceNumber() {
    const today = todayString();
    const seq = documents.filter(function (d) {
        return d.type === "invoice" && d.createdDate === today;
    }).length + 1;
    return "Ф23А-" + today.replace(/-/g, "") + "-" + String(seq).padStart(3, "0");
}

function createInvoice() {
    const containers = getContainersToInvoice();
    if (containers.length === 0) {
        return { error: "Нет закрытых ёмкостей, которые ещё не включены в накладную." };
    }

    const rows = containers.map(function (c) {
        const weightG = getContainerWeightG(c);
        return {
            id: c.id,
            code: containerCode(c),
            directionName: orDash(c.direction),
            shipmentsCount: (c.shipmentIds || []).length,
            weightG: weightG,
            weightText: formatWeightG(weightG)
        };
    });

    const shipmentsCount = rows.reduce(function (sum, r) { return sum + r.shipmentsCount; }, 0);
    const knownRows = rows.filter(function (r) { return typeof r.weightG === "number"; });
    const totalG = knownRows.reduce(function (sum, r) { return sum + r.weightG; }, 0);
    const missingWeightCount = rows.length - knownRows.length;

    const directionNames = [];
    rows.forEach(function (r) {
        if (directionNames.indexOf(r.directionName) === -1) directionNames.push(r.directionName);
    });

    const shipmentIds = [];
    containers.forEach(function (c) {
        (c.shipmentIds || []).forEach(function (id) { shipmentIds.push(id); });
    });
    if (typeof shipments !== "undefined") {
        shipments.forEach(function (s) {
            if (shipmentIds.indexOf(s.id) !== -1) s.status = DOCS_FORMED_SHIPMENT_STATUS;
        });
    }

    const invoiceNumber = makeInvoiceNumber();
    const doc = {
        id: "DOC-I-" + Date.now(),
        type: "invoice",
        title: "Накладная ф.23а № " + invoiceNumber,
        createdAt: new Date().toISOString(),
        createdDate: todayString(),
        printCount: 0,
        data: {
            invoiceNumber: invoiceNumber,
            date: todayString(),
            department: DEPARTMENT_NAME,
            containerIds: rows.map(function (r) { return r.id; }),
            containerCodes: rows.map(function (r) { return r.code; }),
            containersCount: rows.length,
            shipmentsCount: shipmentsCount,
            directionNames: directionNames,
            directions: directionNames.join(", "),
            totalWeightText: knownRows.length === 0
                ? "—"
                : formatWeightG(totalG) + (missingWeightCount ? " (без веса: " + missingWeightCount + ")" : ""),
            missingWeightCount: missingWeightCount,
            rows: rows.map(function (r) {
                return {
                    code: r.code, directionName: r.directionName,
                    shipmentsCount: r.shipmentsCount, weightText: r.weightText
                };
            })
        }
    };
    documents.push(doc);
    if (!saveDocuments()) return { error: "Накладная не сохранена." };
    if (typeof saveData === "function") saveData();
    if (typeof window.addOp === "function") {
    shipmentIds.forEach(function (id) {
        window.addOp(id, "Формирование документов", "Документы сформированы", true);
    });
    }
    return { doc: doc };
}

// ---------- Печать ----------
function printDocument(docId, options) {
    const doc = documents.find(function (d) { return d.id === docId; });
    if (!doc) {
        showDocMessage("Документ не найден в истории.", "error");
        return false;
    }
    if (options && options.simulateError) {
        failPrint(doc, "PRINTER_NOT_RESPONDING", "принтер не ответил. Проверьте подключение и повторите печать.");
        return false;
    }

    renderPrintArea(doc);
    try {
        window.print();
    } catch (error) {
        console.error("Ошибка печати:", error);
        failPrint(doc, "PRINT_DIALOG_FAILED", "браузер не смог открыть окно печати.");
        return false;
    }

    doc.printCount = (doc.printCount || 0) + 1;
    saveDocuments();

    if (doc.type === "label") {
        const container = findContainer(doc.data.containerId);
        if (container) {
            updateContainer(container.id, {
                status: container.status === "closed" ? LABEL_PRINTED_STATUS : container.status,
                labelPrintCount: (container.labelPrintCount || 0) + 1,
                lastLabelPrintAt: new Date().toISOString(),
                printError: null
            });
        }
    }
    renderDocumentsTable();
    if (typeof window.renderContainers === "function") window.renderContainers();
    showDocMessage("Документ отправлен на печать: " + doc.title, "success");
    return true;
}

function failPrint(doc, code, reason) {
    if (doc.type === "label") {
        updateContainer(doc.data.containerId, {
            printError: { code: code, message: reason, at: new Date().toISOString() }
        });
        if (typeof window.renderContainers === "function") window.renderContainers();
    }
    showPrintError(doc.id, reason);
}

function showPrintError(docId, reason) {
    const box = getElement("docMessage");
    if (!box) return;
    box.textContent = "Ошибка печати: " + reason + " ";
    box.className = "message error";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "retry-button";
    retry.textContent = "Повторить печать";
    retry.addEventListener("click", function () { printDocument(docId); });
    box.appendChild(retry);
}

// ---------- История ----------
function searchHistory(filters) {
    const f = filters || {};
    const number = (f.number || "").trim().toLowerCase();
    const direction = (f.direction || "").trim().toLowerCase();

    return documents.filter(function (doc) {
        if (number) {
            const haystack = [doc.title, doc.data.containerId, doc.data.invoiceNumber]
                .concat(doc.data.containerCodes || [])
                .concat(doc.data.containerIds || [])
                .filter(Boolean).join(" ").toLowerCase();
            if (haystack.indexOf(number) === -1) return false;
        }
        if (f.date && doc.createdDate !== f.date) return false;
        if (direction) {
            const names = doc.data.directionNames || [];
            if (!names.some(function (n) { return String(n).toLowerCase().indexOf(direction) !== -1; })) return false;
        }
        return true;
    }).sort(function (a, b) { return b.createdAt.localeCompare(a.createdAt); });
}

function documentTypeName(type) { return type === "label" ? "Ярлык" : "Накладная ф.23а"; }

function renderDocumentsTable() {
    const body = getElement("docTableBody");
    if (!body) return;
    const list = searchHistory(currentFilters);
    body.innerHTML = "";
    getElement("docEmpty").classList.toggle("hidden", list.length > 0);

    list.forEach(function (doc) {
        const tr = document.createElement("tr");
        const printLabel = doc.printCount > 0 ? "Повторная печать" : "Печать";
        tr.innerHTML =
            "<td>" + escapeHtml(doc.title) + "</td>" +
            "<td>" + documentTypeName(doc.type) + "</td>" +
            "<td>" + formatDateRu(doc.createdDate) + "</td>" +
            "<td>" + (doc.printCount || 0) + "</td>" +
            '<td class="row-actions">' +
            '<button type="button" data-action="print" data-id="' + escapeHtml(doc.id) + '">' + printLabel + "</button> " +
            '<button type="button" class="button-secondary" data-action="simulate" data-id="' + escapeHtml(doc.id) + '">Тест: ошибка печати</button>' +
            "</td>";
        body.appendChild(tr);
    });
}

function refreshContainerSelect() {
    const select = getElement("docContainerSelect");
    if (!select) return;
    const closed = getAllContainers().filter(isClosed);
    select.innerHTML = "";
    if (closed.length === 0) {
        const option = document.createElement("option");
        option.value = "";
        option.textContent = "Нет закрытых ёмкостей";
        select.appendChild(option);
        return;
    }
    closed.forEach(function (c) {
        const option = document.createElement("option");
        option.value = c.id;
        option.textContent = containerCode(c) + " — " + orDash(c.direction);
        select.appendChild(option);
    });
}

function refreshDocumentsView() {
    refreshContainerSelect();
    renderDocumentsTable();
    if (typeof window.renderContainers === "function") window.renderContainers();
}
window.refreshDocumentsView = refreshDocumentsView;

function onCreateLabel() {
    const result = createLabel(getElement("docContainerSelect").value);
    if (result.error) return showDocMessage(result.error, "error");
    if (result.existing) {
        showDocMessage("Ярлык для этой ёмкости уже сформирован. Используйте повторную печать.", "error");
    } else {
        showDocMessage("Ярлык сформирован: " + result.doc.title, "success");
    }
    refreshDocumentsView();
}

function onCreateInvoice() {
    const result = createInvoice();
    if (result.error) return showDocMessage(result.error, "error");
    showDocMessage("Накладная сформирована: " + result.doc.data.invoiceNumber +
        ". Статус отправлений: «" + DOCS_FORMED_SHIPMENT_STATUS + "».", "success");
    refreshDocumentsView();
}

function onApplyFilters() {
    currentFilters = {
        number: getElement("historyNumber").value,
        date: getElement("historyDate").value,
        direction: getElement("historyDirection").value
    };
    renderDocumentsTable();
}

function onResetFilters() {
    getElement("historyNumber").value = "";
    getElement("historyDate").value = "";
    getElement("historyDirection").value = "";
    currentFilters = {};
    renderDocumentsTable();
}

function initDocumentsModule() {
    getElement("createLabelButton").addEventListener("click", onCreateLabel);
    getElement("createInvoiceButton").addEventListener("click", onCreateInvoice);
    getElement("historySearchButton").addEventListener("click", onApplyFilters);
    getElement("historyResetButton").addEventListener("click", onResetFilters);
    getElement("docTableBody").addEventListener("click", function (event) {
        const button = event.target.closest("button[data-action]");
        if (!button) return;
        const id = button.dataset.id;
        if (button.dataset.action === "print") printDocument(id);
        if (button.dataset.action === "simulate") printDocument(id, { simulateError: true });
    });
    refreshDocumentsView();
}

if (document.getElementById("documentsPanel")) {
    initDocumentsModule();
}