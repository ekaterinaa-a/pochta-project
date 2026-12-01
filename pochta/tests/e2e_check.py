"""
Сквозная проверка прототипа в Chromium (Playwright).
Запуск:  python3 tests/e2e_check.py   (из папки проекта)
Нужно:   pip install playwright && playwright install chromium
Печать не выполняется: window.print подменяется счётчиком.
"""
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / "index.html").as_uri()

PRINT_STUB = (
    "window.__printCalls = 0;"
    "window.print = function () {"
    "  if (window.__failPrint) throw new Error('printer');"
    "  window.__printCalls++;"
    "};"
)

results = []


def check(name, cond, detail=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + ((" — " + detail) if (detail and not cond) else ""))


def open_page(browser):
    ctx = browser.new_context()
    pg = ctx.new_page()
    pg.errors = []
    pg.on("pageerror", lambda e: pg.errors.append(str(e)))
    pg.add_init_script(PRINT_STUB)
    pg.goto(URL)
    return pg


def find(pg, barcode):
    pg.fill("#barcodeInput", barcode)
    pg.click("#findButton")


def text(pg, sel):
    return pg.text_content(sel) or ""


def storage(pg, key):
    return json.loads(pg.evaluate(f"localStorage.getItem('{key}')") or "null")


def shipment(pg, sid):
    return next(s for s in storage(pg, "postalShipments") or [] if s["id"] == sid)


def containers(pg):
    return storage(pg, "postalContainers") or []


def container_row(pg, code):
    return pg.locator("#containersTableBody tr", has_text=code).first


def create_label(pg, code):
    opts = pg.locator("#docContainerSelect option")
    for i in range(opts.count()):
        if code in (opts.nth(i).text_content() or ""):
            pg.select_option("#docContainerSelect", index=i)
            break
    pg.click("#createLabelButton")


def send(pg, barcode):
    find(pg, barcode)
    pg.click("#sendButton")


# ---------- Сценарии ----------
def s_not_found_and_empty(browser):
    pg = open_page(browser)
    find(pg, "000000000000")
    check("не найдено: сообщение", "не найдено" in text(pg, "#message"))
    find(pg, "")
    check("пустой ввод: сообщение", "Введите штрихкод" in text(pg, "#message"))
    pg.close()


def s_normal_flow_and_auto_container(browser):
    pg = open_page(browser)
    find(pg, "123456789001")
    check("найдено: карточка показана", pg.is_visible("#shipmentInfo"))
    check("проверка: срок истёк, передача разрешена",
          "Срок хранения истёк" in text(pg, "#checkResult") and pg.is_enabled("#sendButton"))
    pg.click("#sendButton")
    check("передача: сообщение об успехе",
          "передано" in text(pg, "#message").lower() or "вложено" in text(pg, "#message").lower(),
          text(pg, "#message"))
    s = shipment(pg, "123456789001")
    check("отправление получило ёмкость и статус «В ёмкости»",
          s["containerId"] and s["status"] == "В ёмкости")
    cs = containers(pg)
    check("создана ёмкость МОС-0001 по направлению Москва",
          len(cs) == 1 and cs[0]["code"] == "МОС-0001" and cs[0]["direction"] == "Москва")
    check("карточка показывает номер ёмкости, а не внутренний id",
          text(pg, "#infoContainer") == "МОС-0001", text(pg, "#infoContainer"))
    find(pg, "123456789001")
    check("повторная проверка: уже назначено",
          "уже назначено" in text(pg, "#checkResult") and not pg.is_enabled("#sendButton"))
    pg.click("#editButton")
    check("редактирование вложенного отправления заблокировано", "уже в ёмкости" in text(pg, "#message"))
    check("инфо: модуль подключён", "подключён" in text(pg, "#integrationStatus"))
    check("страница без ошибок JS", not pg.errors, str(pg.errors))
    pg.close()


def s_checks_block_bad_shipments(browser):
    pg = open_page(browser)
    find(pg, "123456789004")
    check("срок хранения не истёк: передача запрещена",
          "не истёк" in text(pg, "#checkResult") and not pg.is_enabled("#sendButton"))
    find(pg, "123456789006")
    check("не подлежит отправке: блокировка",
          "не подлежит отправке" in text(pg, "#checkResult") and not pg.is_enabled("#sendButton"))
    pg.close()


def s_overflow_creates_new_container(browser):
    pg = open_page(browser)
    pg.evaluate("""localStorage.setItem('postalContainers', JSON.stringify([{
        id:'c-full', code:'МОС-0001', kind:'bag', contentKind:'letters', capacity:1,
        shipmentIds:['x-other'], status:'open', direction:'Москва',
        createdAt:new Date().toISOString(), labelPrintCount:0, printError:null }]))""")
    pg.reload()
    send(pg, "123456789001")
    msg = text(pg, "#containersMessage")
    cs = containers(pg)
    check("переполнение: создана новая ёмкость МОС-0002", any(c["code"] == "МОС-0002" for c in cs))
    check("переполнение: сообщение о заполненной ёмкости", "заполнена" in msg and "МОС-0002" in msg, msg)
    pg.close()


def s_remove_and_resend(browser):
    pg = open_page(browser)
    send(pg, "123456789003")
    check("возвращаемое отправление вложено в КАЗ-0001",
          any(c["code"] == "КАЗ-0001" for c in containers(pg)))
    container_row(pg, "КАЗ-0001").locator("button[data-action=details]").click()
    pg.click("#containersTableBody button[data-action=remove]")
    s = shipment(pg, "123456789003")
    check("извлечение: отправление снова доступно",
          s["containerId"] is None and s["status"] == "Ожидает отправки")
    find(pg, "123456789003")
    check("после извлечения проверка снова разрешает передачу", pg.is_enabled("#sendButton"))
    pg.close()


def s_edit_before_send(browser):
    pg = open_page(browser)
    find(pg, "123456789003")
    pg.click("#editButton")
    pg.fill("#editRecipient", "Сидорова Анна С.")
    pg.click("#shipmentEditForm button[type=submit]")
    check("редактирование: изменения сохранены", "сохранены" in text(pg, "#message"))
    check("редактирование: данные записаны",
          shipment(pg, "123456789003")["recipient"] == "Сидорова Анна С.")
    pg.close()


def s_label_print_and_error(browser):
    pg = open_page(browser)
    send(pg, "123456789001")
    container_row(pg, "МОС-0001").locator("button[data-action=close]").click()
    check("закрытие: ёмкость закрыта",
          any(c["code"] == "МОС-0001" and c["status"] == "closed" for c in containers(pg)))
    create_label(pg, "МОС-0001")
    check("ярлык сформирован", "сформирован" in text(pg, "#docMessage"), text(pg, "#docMessage"))
    pg.click("#docTableBody button[data-action=simulate]")
    check("ошибка печати: сообщение", "Ошибка печати" in text(pg, "#docMessage"))
    check("ошибка печати: есть кнопка повтора", pg.locator(".retry-button").count() == 1)
    cont = next(c for c in containers(pg) if c["code"] == "МОС-0001")
    check("ошибка печати записана в ёмкость",
          cont["printError"] and cont["printError"]["code"] == "PRINTER_NOT_RESPONDING")
    pg.click(".retry-button")
    check("повтор печати: успешно", pg.evaluate("window.__printCalls") == 1)
    cont = next(c for c in containers(pg) if c["code"] == "МОС-0001")
    check("успешная печать очищает ошибку и ставит статус «ярлык напечатан»",
          cont["printError"] is None and cont["status"] == "label_printed" and cont["labelPrintCount"] == 1)
    pg.evaluate("window.__failPrint = true")
    pg.click("#docTableBody button[data-action=print]")
    check("реальная ошибка принтера перехвачена",
          "браузер не смог" in text(pg, "#docMessage"), text(pg, "#docMessage"))
    pg.evaluate("window.__failPrint = false")
    pg.close()


def s_invoice_history_reprint_and_lock(browser):
    pg = open_page(browser)
    send(pg, "123456789001")
    send(pg, "123456789002")
    container_row(pg, "МОС-0001").locator("button[data-action=close]").click()
    container_row(pg, "САН-0001").locator("button[data-action=close]").click()
    create_label(pg, "МОС-0001")
    create_label(pg, "САН-0001")
    pg.click("#createInvoiceButton")
    check("накладная сформирована", "Накладная сформирована" in text(pg, "#docMessage"), text(pg, "#docMessage"))
    check("статус отправлений: «Документы сформированы»",
          shipment(pg, "123456789001")["status"] == "Документы сформированы" and
          shipment(pg, "123456789002")["status"] == "Документы сформированы")
    check("ёмкости в накладной нельзя переоткрыть",
          container_row(pg, "МОС-0001").locator("button[data-action=reopen]").count() == 0)
    pg.fill("#historyNumber", "МОС-0001")
    pg.click("#historySearchButton")
    check("история: поиск по номеру ёмкости находит ярлык и накладную",
          pg.locator("#docTableBody tr").count() == 2)
    pg.fill("#historyNumber", "")
    pg.fill("#historyDirection", "петерб")
    pg.click("#historySearchButton")
    check("история: фильтр по направлению «петерб»: ярлык САН-0001 и накладная",
          pg.locator("#docTableBody tr").count() == 2)
    pg.fill("#historyDirection", "казан")
    pg.click("#historySearchButton")
    check("история: направление «казан» не даёт документов",
          pg.locator("#docTableBody tr").count() == 0)
    pg.click("#historyResetButton")
    inv = pg.locator("#docTableBody tr", has_text="Накладная").first
    inv.locator("button[data-action=print]").click()
    printed = pg.text_content("#printArea") or ""
    check("накладная: вес 1.57 кг (120 г + 1450 г)", "1.57 кг" in printed, printed[:200])
    check("накладная: 2 ёмкости и 2 отправления",
          "Количество ёмкостей" in printed and ">2<" in pg.inner_html("#printArea"))
    pg.close()


def s_persistence(browser):
    pg = open_page(browser)
    send(pg, "123456789001")
    container_row(pg, "МОС-0001").locator("button[data-action=close]").click()
    create_label(pg, "МОС-0001")
    pg.click("#docTableBody button[data-action=print]")
    pg.reload()
    check("после перезагрузки: ёмкость и статус сохранены",
          container_row(pg, "МОС-0001").count() == 1 and "Ярлык напечатан" in text(pg, "#containersTableBody"))
    check("после перезагрузки: ярлык в истории",
          pg.locator("#docTableBody tr", has_text="Ярлык").count() == 1)
    pg.close()


def s_reopen_before_invoice(browser):
    pg = open_page(browser)
    send(pg, "123456789001")
    container_row(pg, "МОС-0001").locator("button[data-action=close]").click()
    container_row(pg, "МОС-0001").locator("button[data-action=reopen]").click()
    check("переоткрытие до накладной разрешено",
          any(c["code"] == "МОС-0001" and c["status"] == "reopened" for c in containers(pg)))
    pg.close()


SCENARIOS = [
    s_not_found_and_empty,
    s_normal_flow_and_auto_container,
    s_checks_block_bad_shipments,
    s_overflow_creates_new_container,
    s_remove_and_resend,
    s_edit_before_send,
    s_label_print_and_error,
    s_invoice_history_reprint_and_lock,
    s_persistence,
    s_reopen_before_invoice,
]

if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for scenario in SCENARIOS:
            print("\n== " + scenario.__name__)
            try:
                scenario(browser)
            except Exception as exc:
                check(scenario.__name__ + " выполнился без исключений", False, repr(exc))
        browser.close()
    failed = [n for n, ok in results if not ok]
    print(f"\nИТОГО: {len(results) - len(failed)} из {len(results)} проверок пройдено")
    sys.exit(1 if failed else 0)