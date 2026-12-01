// Модуль ёмкостей (Оля). Обёрнут в замыкание — имена не конфликтуют с другими модулями.
// API: window.addShipmentToContainer(shipment), window.renderContainers(), window.getContainerCode(id)
(function () {
    const STORAGE_KEY = "postalContainers";
    const DEFAULT_CAPACITY = 20;
    const ASSIGNED_STATUS = "В ёмкости";
    const DEFAULT_STATUS_AFTER_REMOVE = "Ожидает отправки";
    const CONTAINER_KINDS = { bag: "Мешок", box: "Коробка", pallet: "Паллет", roll: "Рулон" };
    const CONTENT_KINDS = { letters: "Письма", parcels: "Посылки", mixed: "Смешанное", docs: "Документы" };
    const CONTENT_BY_TYPE = { "Письмо": "letters", "Посылка": "parcels", "Бандероль": "mixed" };
    const STATUS_NAMES = {
        open: "Открыта", closed: "Закрыта",
        label_printed: "Ярлык напечатан", reopened: "Переоткрыта"
    };
    let openDetailsId = null;

    function load() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            return saved ? JSON.parse(saved) : [];
        } catch (error) {
            console.warn("Не удалось загрузить ёмкости:", error);
            return [];
        }
    }

    function persist(list) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
            return true;
        } catch (error) {
            console.error("Не удалось сохранить ёмкости:", error);
            return false;
        }
    }

    function esc(value) {
        return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
    }

    function msg(text, type) {
        const box = document.getElementById("containersMessage");
        if (!box) return;
        box.textContent = text;
        box.className = "message" + (type ? " " + type : "");
    }

    function refreshOthers() {
        if (typeof window.refreshDocumentsView === "function") window.refreshDocumentsView();
        renderContainers();
    }

    // «г. Москва, ул. Ленина, д. 10» → «Москва»
    function destinationCity(shipment) {
        const match = /г\.\s*([^,]+)/.exec(shipment.address || "");
        return match ? match[1].trim() : "Без направления";
    }

    function makeCode(direction, list) {
        const prefix = direction.replace(/[^А-Яа-яA-Za-z]/g, "").slice(0, 3).toUpperCase() || "ЕМК";
        let seq = list.filter(function (c) { return c.code && c.code.indexOf(prefix + "-") === 0; }).length + 1;
        let code = prefix + "-" + String(seq).padStart(4, "0");
        while (list.some(function (c) { return c.code === code; })) {
            seq += 1;
            code = prefix + "-" + String(seq).padStart(4, "0");
        }
        return code;
    }

    function newContainer(direction, kind, contentKind, list) {
        return {
            id: "C-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
            code: makeCode(direction, list),
            kind: kind || "bag",
            contentKind: contentKind || "mixed",
            model: "", tareNumber: "", sealNumber: "",
            weightG: undefined,
            capacity: DEFAULT_CAPACITY,
            shipmentIds: [],
            status: "open",
            direction: direction,
            createdAt: new Date().toISOString(),
            closedAt: undefined,
            labelPrintCount: 0,
            lastLabelPrintAt: undefined,
            printError: null
        };
    }

    function findShipmentById(id) {
        return typeof shipments !== "undefined"
            ? shipments.find(function (s) { return s.id === id; })
            : null;
    }

    function isInvoiced(containerId) {
        return typeof getInvoicedContainerIds === "function" &&
            getInvoicedContainerIds().indexOf(containerId) !== -1;
    }

    // ---------- Вложение отправления (вызывает scan.js) ----------
    function addShipmentToContainer(shipment) {
        if (!shipment) return false;
        if (shipment.containerId) {
            msg("Отправление уже вложено в ёмкость.", "error");
            return false;
        }
        const list = load();
        const city = destinationCity(shipment);
        let target = list.find(function (c) {
            return c.status === "open" && c.direction === city && c.shipmentIds.length < c.capacity;
        });

        let note = "";
        if (!target) {
            const full = list.find(function (c) { return c.status === "open" && c.direction === city; });
            target = newContainer(city, "bag", CONTENT_BY_TYPE[shipment.type] || "mixed", list);
            list.push(target);
            note = full
                ? " Ёмкость " + full.code + " заполнена, создана новая " + target.code + "."
                : " Создана новая ёмкость " + target.code + ".";
        }

        const previousStatus = shipment.status;
        target.shipmentIds.push(shipment.id);
        shipment.prevStatus = previousStatus;
        shipment.status = ASSIGNED_STATUS;
        shipment.containerId = target.id;

        if (!persist(list)) {
            target.shipmentIds.pop();
            shipment.status = previousStatus;
            shipment.containerId = null;
            delete shipment.prevStatus;
            msg("Не удалось сохранить ёмкость. Отправление не вложено.", "error");
            return false;
        }
        msg("Отправление вложено в ёмкость " + target.code + "." + note, "success");
        refreshOthers();
        return true;
    }

    function createContainerManually(direction, kind) {
        const city = (direction || "").trim();
        if (!city) return msg("Укажите направление новой ёмкости.", "error");
        const list = load();
        const container = newContainer(city, kind, "mixed", list);
        list.push(container);
        if (persist(list)) {
            msg("Создана ёмкость " + container.code + ".", "success");
            refreshOthers();
        }
    }

    function closeContainer(id) {
        const list = load();
        const c = list.find(function (x) { return x.id === id; });
        if (!c) return msg("Ёмкость не найдена.", "error");
        if (c.status !== "open" && c.status !== "reopened") return msg("Ёмкость уже закрыта.", "error");
        if (c.shipmentIds.length === 0) return msg("Нельзя закрыть пустую ёмкость.", "error");
        c.status = "closed";
        c.closedAt = new Date().toISOString();
        if (persist(list)) {
            msg("Ёмкость " + c.code + " закрыта. Теперь можно сформировать ярлык.", "success");
            openDetailsId = null;
            refreshOthers();
        }
    }

    function reopenContainer(id) {
        const list = load();
        const c = list.find(function (x) { return x.id === id; });
        if (!c) return msg("Ёмкость не найдена.", "error");
        if (c.status !== "closed" && c.status !== "label_printed") return msg("Ёмкость не закрыта.", "error");
        if (isInvoiced(c.id)) return msg("Нельзя переоткрыть: ёмкость уже включена в накладную.", "error");
        c.status = "reopened";
        if (persist(list)) {
            msg("Ёмкость " + c.code + " переоткрыта. После изменений закройте её снова.", "success");
            refreshOthers();
        }
    }

    function removeShipment(containerId, shipmentId) {
        const list = load();
        const c = list.find(function (x) { return x.id === containerId; });
        if (!c) return msg("Ёмкость не найдена.", "error");
        if (c.status !== "open" && c.status !== "reopened") {
            return msg("Состав закрытой ёмкости нельзя менять. Переоткройте ёмкость.", "error");
        }
        c.shipmentIds = c.shipmentIds.filter(function (id) { return id !== shipmentId; });
        const shipment = findShipmentById(shipmentId);
        if (shipment) {
            shipment.containerId = null;
            shipment.status = shipment.prevStatus || DEFAULT_STATUS_AFTER_REMOVE;
            delete shipment.prevStatus;
            if (typeof saveData === "function") saveData();
        }
        if (persist(list)) {
            msg("Отправление " + shipmentId + " извлечено из ёмкости " + c.code + ".", "success");
            refreshOthers();
            if (typeof window.addOp === "function") {
                window.addOp(shipmentId, "Извлечение из ёмкости", "Возвращено", true);
            }
        }
    }

    function saveRequisites(id, form) {
        const list = load();
        const c = list.find(function (x) { return x.id === id; });
        if (!c) return msg("Ёмкость не найдена.", "error");
        if (c.status !== "open" && c.status !== "reopened") {
            return msg("Ёмкость закрыта. Переоткройте её, чтобы менять реквизиты.", "error");
        }
        const capacity = parseInt(form.capacity, 10);
        if (Number.isNaN(capacity) || capacity < 1) return msg("Вместимость должна быть не меньше 1.", "error");
        if (capacity < c.shipmentIds.length) {
            return msg("Вместимость не может быть меньше числа отправлений (" + c.shipmentIds.length + ").", "error");
        }
        const weightKg = String(form.weightKg || "").trim().replace(",", ".");
        let weightG;
        if (weightKg !== "") {
            const kg = Number(weightKg);
            if (Number.isNaN(kg) || kg < 0) return msg("Вес должен быть положительным числом.", "error");
            weightG = Math.round(kg * 1000);
        }
        c.kind = form.kind || c.kind;
        c.contentKind = form.contentKind || c.contentKind;
        c.model = (form.model || "").trim();
        c.tareNumber = (form.tareNumber || "").trim();
        c.sealNumber = (form.sealNumber || "").trim();
        c.weightG = weightG;
        c.capacity = capacity;
        if (persist(list)) {
            msg("Реквизиты ёмкости " + c.code + " сохранены.", "success");
            refreshOthers();
        }
    }

    // ---------- Отображение ----------
    function selectOptions(dict, selected) {
        return Object.keys(dict).map(function (key) {
            return '<option value="' + key + '"' + (key === selected ? " selected" : "") + ">" +
                esc(dict[key]) + "</option>";
        }).join("");
    }

    function detailsInner(c) {
        const editable = c.status === "open" || c.status === "reopened";
        const disabled = editable ? "" : " disabled";
        const rows = c.shipmentIds.map(function (id) {
            const s = findShipmentById(id);
            const action = editable
                ? '<button type="button" class="button-secondary" data-action="remove" data-id="' +
                  esc(c.id) + '" data-shipment="' + esc(id) + '">Извлечь</button>'
                : "";
            return "<tr><td>" + esc(id) + "</td><td>" + esc(s ? s.recipient : "—") +
                "</td><td>" + esc(s ? s.type : "—") + "</td><td>" + action + "</td></tr>";
        }).join("");
        const weightKg = typeof c.weightG === "number" ? (c.weightG / 1000) : "";

        return '<p class="hint">Состав: ' + c.shipmentIds.length + " из " + c.capacity + "</p>" +
            (rows
                ? '<table class="doc-table"><thead><tr><th>Штрихкод</th><th>Получатель</th><th>Тип</th><th></th></tr></thead><tbody>' + rows + "</tbody></table>"
                : '<p class="hint">Ёмкость пуста.</p>') +
            '<form class="req-form" data-id="' + esc(c.id) + '">' +
            '<div class="req-grid">' +
            '<label>Вид ёмкости<select name="kind"' + disabled + ">" + selectOptions(CONTAINER_KINDS, c.kind) + "</select></label>" +
            '<label>Вид вложения<select name="contentKind"' + disabled + ">" + selectOptions(CONTENT_KINDS, c.contentKind) + "</select></label>" +
            '<label>Модель тары<input name="model" type="text" value="' + esc(c.model) + '"' + disabled + "></label>" +
            '<label>Номер тары<input name="tareNumber" type="text" value="' + esc(c.tareNumber) + '"' + disabled + "></label>" +
            '<label>Номер пломбы<input name="sealNumber" type="text" value="' + esc(c.sealNumber) + '"' + disabled + "></label>" +
            '<label>Вес, кг<input name="weightKg" type="text" inputmode="decimal" value="' + esc(weightKg) + '" placeholder="авто"' + disabled + "></label>" +
            '<label>Вместимость<input name="capacity" type="number" min="1" value="' + esc(c.capacity) + '"' + disabled + "></label>" +
            "</div>" +
            (editable ? '<div class="action-row"><button type="submit">Сохранить реквизиты</button></div>' : "") +
            "</form>";
    }

    function renderContainers() {
        const body = document.getElementById("containersTableBody");
        if (!body) return;
        const list = load();
        body.innerHTML = "";

        const empty = document.getElementById("containersEmpty");
        if (empty) empty.classList.toggle("hidden", list.length > 0);

        list.forEach(function (c) {
            const invoiced = isInvoiced(c.id);
            const canClose = (c.status === "open" || c.status === "reopened") && c.shipmentIds.length > 0;
            const canReopen = (c.status === "closed" || c.status === "label_printed") && !invoiced;

            const actions =
                '<button type="button" class="button-secondary" data-action="details" data-id="' + esc(c.id) + '">' +
                (openDetailsId === c.id ? "Скрыть" : "Состав") + "</button> " +
                (canClose ? '<button type="button" data-action="close" data-id="' + esc(c.id) + '">Закрыть</button> ' : "") +
                (canReopen ? '<button type="button" class="button-secondary" data-action="reopen" data-id="' + esc(c.id) + '">Переоткрыть</button>' : "");

            const tr = document.createElement("tr");
            tr.innerHTML =
                "<td>" + esc(c.code) + "</td>" +
                "<td>" + esc(c.direction) + "</td>" +
                "<td>" + esc(CONTAINER_KINDS[c.kind] || c.kind) + "</td>" +
                "<td>" + esc(CONTENT_KINDS[c.contentKind] || c.contentKind) + "</td>" +
                "<td>" + c.shipmentIds.length + " / " + c.capacity + "</td>" +
                "<td>" + esc(STATUS_NAMES[c.status] || c.status) + (invoiced ? " · в накладной" : "") +
                (c.printError ? " · ошибка печати" : "") + "</td>" +
                '<td class="row-actions">' + actions + "</td>";
            body.appendChild(tr);

            if (openDetailsId === c.id) {
                const detailsTr = document.createElement("tr");
                detailsTr.className = "details-row";
                detailsTr.innerHTML = '<td colspan="7">' + detailsInner(c) + "</td>";
                body.appendChild(detailsTr);
            }
        });
    }

    function onClick(event) {
        const button = event.target.closest("button[data-action]");
        if (!button) return;
        const id = button.dataset.id;
        if (button.dataset.action === "details") {
            openDetailsId = openDetailsId === id ? null : id;
            renderContainers();
        } else if (button.dataset.action === "close") {
            closeContainer(id);
        } else if (button.dataset.action === "reopen") {
            reopenContainer(id);
        } else if (button.dataset.action === "remove") {
            removeShipment(id, button.dataset.shipment);
        }
    }

    function onSubmit(event) {
        const form = event.target.closest("form.req-form");
        if (!form) return;
        event.preventDefault();
        const data = {};
        new FormData(form).forEach(function (value, key) { data[key] = value; });
        saveRequisites(form.dataset.id, data);
    }

    function init() {
        if (!document.getElementById("containersPanel")) return;
        document.getElementById("newContainerButton").addEventListener("click", function () {
            createContainerManually(
                document.getElementById("newContainerDirection").value,
                document.getElementById("newContainerKind").value
            );
        });
        const body = document.getElementById("containersTableBody");
        body.addEventListener("click", onClick);
        body.addEventListener("submit", onSubmit);

        const status = document.getElementById("integrationStatus");
        if (status) status.textContent = "Модуль ёмкостей подключён: отправления вкладываются в ёмкости автоматически.";
        renderContainers();
    }

    window.addShipmentToContainer = addShipmentToContainer;
    window.renderContainers = renderContainers;
    window.getContainerCode = function (id) {
        const c = load().find(function (x) { return x.id === id; });
        return c ? c.code : id;
    };

    init();
})();