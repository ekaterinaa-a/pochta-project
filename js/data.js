// Общие тестовые данные. Все ФИО и адреса вымышленные.
const defaultShipments = [
    {
        id: "123456789001",
        recipient: "Иванов Иван Иванович",
        address: "г. Москва, ул. Ленина, д. 10",
        type: "Письмо",
        source: "Принятое",
        direction: "accepted",
        storageEndDate: "2026-11-20",
        status: "На хранении",
        containerId: null,
        weightG: 120
    },
    {
        id: "123456789002",
        recipient: "Петров Петр Петрович",
        address: "г. Санкт-Петербург, ул. Мира, д. 5",
        type: "Посылка",
        source: "Досылаемое",
        direction: "forward",
        storageEndDate: "2026-12-10",
        status: "Ожидает отправки",
        containerId: null,
        weightG: 1450
    },
    {
        id: "123456789003",
        recipient: "Сидорова Анна Сергеевна",
        address: "г. Казань, ул. Центральная, д. 7",
        type: "Бандероль",
        source: "Возвращаемое",
        direction: "return",
        storageEndDate: "2026-12-15",
        status: "Ожидает отправки",
        containerId: null,
        weightG: 380
    },
    {
        id: "123456789004",
        recipient: "Смирнов Алексей Олегович",
        address: "г. Самара, ул. Победы, д. 15",
        type: "Письмо",
        source: "Принятое",
        direction: "accepted",
        storageEndDate: "2099-12-31",
        status: "На хранении",
        containerId: null,
        weightG: 60
    },
    {
        id: "123456789005",
        recipient: "Кузнецова Мария Андреевна",
        address: "г. Москва, ул. Садовая, д. 3",
        type: "Посылка",
        source: "Принятое",
        direction: "accepted",
        storageEndDate: "2026-11-25",
        status: "На хранении",
        containerId: null,
        weightG: 2300
    },
    {
        id: "123456789006",
        recipient: "Егорова Ольга Павловна",
        address: "г. Тверь, ул. Новая, д. 9",
        type: "Письмо",
        source: "Принятое",
        direction: "accepted",
        storageEndDate: "2026-11-25",
        status: "Не подлежит отправке",
        containerId: null,
        weightG: 45
    }
];

let shipments = loadShipments();

function loadShipments() {
    try {
        const savedData = localStorage.getItem("postalShipments");
        if (savedData) return JSON.parse(savedData);
    } catch (error) {
        console.warn("Не удалось загрузить сохранённые данные:", error);
    }
    return defaultShipments.map(function (shipment) {
        return { ...shipment };
    });
}

function saveData() {
    try {
        localStorage.setItem("postalShipments", JSON.stringify(shipments));
    } catch (error) {
        console.error("Не удалось сохранить данные:", error);
    }
}