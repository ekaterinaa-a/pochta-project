// Модуль Кати: поиск, проверка и редактирование отправлений.
let currentShipment = null;

const PROCESSED_STATUSES = ["В ёмкости", "Отправлено", "Документы сформированы"];
const NOT_DISPATCHABLE_STATUS = "Не подлежит отправке";

function getElement(id) {
    return document.getElementById(id);
}

function showMessage(text, type) {
    const message = getElement("message");
    message.textContent = text;
    message.className = "message";
    if (type) message.classList.add(type);
}

function getDirectionName(direction) {
    if (direction === "accepted") return "Принятое";
    if (direction === "forward") return "Досылаемое";
    if (direction === "return") return "Возвращаемое";
    return "Неизвестное направление";
}

function findShipment() {
    const barcode = getElement("barcodeInput").value.trim();
    if (barcode === "") {
        showMessage("Введите штрихкод отправления.", "error");
        return;
    }
    currentShipment = shipments.find(function (s) { return s.id === barcode; }) || null;
    if (!currentShipment) {
        getElement("shipmentInfo").classList.add("hidden");
        getElement("editForm").classList.add("hidden");
        showMessage("Отправление с таким штрихкодом не найдено.", "error");
        return;
    }
    displayShipment(currentShipment);
    checkShipment();
    showMessage("Отправление найдено.", "success");
}

function displayShipment(shipment) {
    getElement("infoId").textContent = shipment.id || "Не указано";
    getElement("infoRecipient").textContent = shipment.recipient || "Не указано";
    getElement("infoAddress").textContent = shipment.address || "Не указан";
    getElement("infoType").textContent = shipment.type || "Не указан";
    getElement("infoSource").textContent = shipment.source || "Не указан";
    getElement("infoDirection").textContent = getDirectionName(shipment.direction);
    getElement("infoStorageEndDate").textContent = shipment.storageEndDate || "Не указана";
    getElement("infoContainer").textContent = shipment.containerId
        ? (typeof window.getContainerCode === "function"
            ? window.getContainerCode(shipment.containerId)
            : shipment.containerId)
        : "Не назначена";
    getElement("statusBadge").textContent = shipment.status || "Статус не указан";
    getElement("shipmentInfo").classList.remove("hidden");
    getElement("editForm").classList.add("hidden");
}

// Записывает текст проверки, сохраняя заголовок блока.
function setCheckResult(text, type) {
    const result = getElement("checkResult");
    result.className = "check-result" + (type ? " " + type : "");
    result.innerHTML = '<div class="check-label">Результат проверки</div><p></p>';
    result.querySelector("p").textContent = text;
}

function checkShipment() {
    if (!currentShipment) return;
    const sendButton = getElement("sendButton");
    sendButton.disabled = true;

    const requiredFields = [
        currentShipment.id, currentShipment.recipient, currentShipment.address,
        currentShipment.type, currentShipment.direction
    ];
    if (requiredFields.some(function (v) { return !v || String(v).trim() === ""; })) {
        setCheckResult("Нельзя передать: заполнены не все обязательные данные.", "error");
        return;
    }
    if (currentShipment.containerId) {
        setCheckResult("Отправление уже назначено в ёмкость.", "error");
        return;
    }
    if (PROCESSED_STATUSES.indexOf(currentShipment.status) !== -1) {
        setCheckResult("Отправление уже обработано.", "error");
        return;
    }
    if (currentShipment.status === NOT_DISPATCHABLE_STATUS) {
        setCheckResult("Отправление не подлежит отправке. Передача запрещена.", "error");
        return;
    }
    if (currentShipment.direction === "forward" || currentShipment.direction === "return") {
        setCheckResult("Проверка пройдена. Можно передать в распределение.", "success");
        sendButton.disabled = false;
        return;
    }
    if (currentShipment.direction === "accepted") {
        if (!currentShipment.storageEndDate) {
            setCheckResult("Нельзя проверить: не указана дата окончания хранения.", "error");
            return;
        }
        const endDate = new Date(currentShipment.storageEndDate + "T00:00:00");
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (Number.isNaN(endDate.getTime())) {
            setCheckResult("Дата окончания хранения указана неверно.", "error");
            return;
        }
        if (endDate > today) {
            setCheckResult("Срок хранения ещё не истёк. Передача запрещена.", "error");
            return;
        }
        setCheckResult("Срок хранения истёк. Можно передать в распределение.", "success");
        sendButton.disabled = false;
        return;
    }
    setCheckResult("Неизвестная категория отправления. Требуется проверка.", "error");
}

function showEditForm() {
    if (!currentShipment) return;
    if (currentShipment.containerId) {
        showMessage("Отправление уже в ёмкости. Сначала извлеките его из ёмкости, затем редактируйте.", "error");
        return;
    }
    getElement("editRecipient").value = currentShipment.recipient || "";
    getElement("editAddress").value = currentShipment.address || "";
    getElement("editType").value = currentShipment.type || "Письмо";
    getElement("editDirection").value = currentShipment.direction || "accepted";
    getElement("editStorageEndDate").value = currentShipment.storageEndDate || "";
    getElement("editForm").classList.remove("hidden");
}

function saveShipmentChanges(event) {
    event.preventDefault();
    if (!currentShipment) return;
    if (currentShipment.containerId) {
        showMessage("Отправление уже в ёмкости. Редактирование недоступно.", "error");
        return;
    }
    const recipient = getElement("editRecipient").value.trim();
    const address = getElement("editAddress").value.trim();
    const type = getElement("editType").value;
    const direction = getElement("editDirection").value;
    const storageEndDate = getElement("editStorageEndDate").value;

    if (!recipient || !address || !type || !direction) {
        showMessage("Заполните все обязательные поля.", "error");
        return;
    }
    if (direction === "accepted" && !storageEndDate) {
        showMessage("Для принятого отправления укажите дату окончания хранения.", "error");
        return;
    }

    currentShipment.recipient = recipient;
    currentShipment.address = address;
    currentShipment.type = type;
    currentShipment.direction = direction;
    currentShipment.source = getDirectionName(direction);
    currentShipment.storageEndDate = storageEndDate;

    saveData();
    displayShipment(currentShipment);
    checkShipment();
    showMessage("Изменения сохранены.", "success");
}

function cancelEdit() {
    getElement("editForm").classList.add("hidden");
}

// Точка интеграции с модулем Оли.
function sendToContainer() {
    if (!currentShipment) return;
    checkShipment();
    if (getElement("sendButton").disabled) {
        showMessage("Отправление не прошло проверку.", "error");
        return;
    }
    if (typeof window.addShipmentToContainer !== "function") {
        showMessage("Модуль ёмкостей пока не подключён.", "error");
        return;
    }
    const added = window.addShipmentToContainer(currentShipment);
    if (added !== true) {
        showMessage("Модуль ёмкостей не подтвердил добавление отправления.", "error");
        return;
    }
    saveData();
    displayShipment(currentShipment);
    checkShipment();
    showMessage("Отправление передано в модуль распределения.", "success");
    if (typeof window.addOp === "function") {
        window.addOp(currentShipment.id, "Назначение в ёмкость", "Обработано", true);
    }
}

function clearSearch() {
    getElement("barcodeInput").value = "";
    currentShipment = null;
    getElement("shipmentInfo").classList.add("hidden");
    getElement("editForm").classList.add("hidden");
    showMessage("", "");
    getElement("barcodeInput").focus();
}

getElement("findButton").addEventListener("click", findShipment);
getElement("clearButton").addEventListener("click", clearSearch);
getElement("editButton").addEventListener("click", showEditForm);
getElement("sendButton").addEventListener("click", sendToContainer);
getElement("cancelEditButton").addEventListener("click", cancelEdit);
getElement("shipmentEditForm").addEventListener("submit", saveShipmentChanges);
getElement("barcodeInput").addEventListener("keydown", function (event) {
    if (event.key === "Enter") findShipment();
});