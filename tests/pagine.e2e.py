"""Prova delle pagine in un browser vero (Chromium, telefono simulato) contro `wrangler dev` in locale.
Apre le pagine principali come socio e come referente e fallisce se compare un errore JavaScript
o se manca il contenuto atteso. Uso: python3 tests/pagine.e2e.py (serve `pip install playwright` + `playwright install chromium`)."""
import hashlib, os, re, secrets, signal, subprocess, sys, time, urllib.request
from playwright.sync_api import expect, sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATE = os.environ.get('E2E_STATE', '/tmp/cca-e2e-state')
PORT = 8797
BASE = f'http://localhost:{PORT}'

def wrangler(*args, **kw):
    return subprocess.run(['npx', 'wrangler', *args], cwd=ROOT, capture_output=True, text=True, **kw)

def contrast(foreground, background):
    def luminance(rgb):
        red, green, blue = (int(value) / 255 for value in re.findall(r'\d+', rgb)[:3])
        channels = (x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in (red, green, blue))
        return sum(weight * channel for weight, channel in zip((.2126, .7152, .0722), channels))
    darker, lighter = sorted((luminance(foreground), luminance(background)))
    return (lighter + .05) / (darker + .05)

def check_missions(page, organizer):
    page.set_viewport_size({'width': 320, 'height': 844})
    page.goto(f'{BASE}/#missioni')
    running = page.get_by_role('region', name='Missioni in corso')
    catalog = page.get_by_role('region', name='Catalogo delle missioni')
    catalog.get_by_text('Filtra e cerca', exact=True).click()
    catalog.get_by_label('Percorso').select_option('solidarieta')
    catalog.get_by_label('Cerca una missione').fill('Nessuna corrispondenza')
    expect(catalog.get_by_role('status')).to_have_text('0 missioni trovate')
    catalog.get_by_role('button', name='Azzera filtri').click()
    expect(catalog.get_by_label('Cerca una missione')).to_be_focused()
    catalog.get_by_label('Cerca una missione').fill('Montare il tavolo')
    expect(catalog.get_by_role('status')).to_have_text('1 missione trovata')
    choice = catalog.get_by_role('listitem').filter(has_text='Montare il tavolo')
    expect(choice.get_by_text('Da iniziare', exact=True)).to_be_visible()
    choice.get_by_role('button', name='Prendi in carico').press('Enter')
    expect(page.locator('#mission-running')).to_be_focused()
    expect(running.get_by_text('In corso', exact=True)).to_be_visible()
    expect(running.get_by_text('Fai il check-in in sede prima di inviare la missione.')).to_be_visible()
    assert running.get_by_role('button', name='Invia per la verifica').count() == 0
    page.emulate_media(color_scheme='dark')
    page.get_by_role('button', name='Registra il tuo ingresso').press('Enter')
    checkin = page.get_by_role('dialog', name='✓ Sei in sede!')
    expect(checkin).to_be_visible()
    fg, bg = page.locator('#banner.banner-ok').evaluate("el => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]")
    assert contrast(fg, bg) >= 4.5, (fg, bg)
    checkin.get_by_role('button', name='Va bene').press('Enter')
    expect(page.locator('#mission-running')).to_be_focused()
    running.get_by_text('Dettagli e nota per il referente', exact=True).click()
    running.get_by_label('Nota facoltativa').fill('Il tavolo è pronto.')
    running.get_by_role('button', name='Invia per la verifica').press('Enter')
    page.get_by_role('dialog', name='✓ Richiesta inviata').get_by_role('button', name='Va bene').press('Enter')
    expect(page.locator('#mission-waiting')).to_be_focused()
    waiting = page.get_by_role('region', name='Richieste di verifica')
    rows = waiting.get_by_role('listitem')
    assert rows.count() == 2, rows.all_inner_texts()
    request = rows.filter(has_text='Montare il tavolo')
    expect(request.get_by_text('In attesa di verifica', exact=True)).to_be_visible()
    request.get_by_text('La tua nota', exact=True).click()
    expect(request.get_by_text('Il tavolo è pronto.')).to_be_visible()
    jobs = page.request.get(f'{BASE}/api/my/assignments').json()['assignments']
    assignment = next(job for job in jobs if job['type_id'] == 'e2e-tavolo')
    verified = organizer.post(f"{BASE}/api/chores/{assignment['log_id']}/verify", headers={'Origin': BASE}, data={})
    assert verified.ok, verified.text()
    page.reload()
    page.get_by_text('Storico delle missioni', exact=True).click()
    completed = page.locator('.mission-task').filter(has_text='Montare il tavolo').filter(has_text='Completata')
    expect(completed.get_by_text('Completata', exact=True)).to_be_visible()
    expect(completed.get_by_text('24 XP e 2 Tumazzi assegnati.')).to_be_visible()
    for scheme in ('light', 'dark'):
        page.emulate_media(color_scheme=scheme)
        for state in page.locator('.mission-state:visible').all():
            fg, bg = state.evaluate("el => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]")
            assert contrast(fg, bg) >= 4.5, (scheme, fg, bg)
    if os.environ.get('E2E_SCREENSHOTS'):
        page.screenshot(path=os.path.join(os.environ['E2E_SCREENSHOTS'], 'lista-missioni.png'), full_page=True)

subprocess.run(['rm', '-rf', STATE])
r = wrangler('d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', STATE)
assert r.returncode == 0, r.stdout + r.stderr
tokens = {m: secrets.token_hex(32) for m in ('socio', 'referente', 'missioni')}
sql = "INSERT INTO members (id,email,pseudonym,role,status) VALUES ('socio','socio@example.test','Socio Prova','participant','approved'),('referente','ref@example.test','Referente Prova','organizer','approved'),('missioni','missioni@example.test','Socio Missioni','participant','approved');"
for m, t in tokens.items():
    sql += f"INSERT INTO sessions (token_hash,member_id,expires_at) VALUES ('{hashlib.sha256(t.encode()).hexdigest()}','{m}',unixepoch()+3600);"
sql += "INSERT INTO accessi (id,member_id,direction,at,source) VALUES (901,'socio','IN',unixepoch()-30000,'pannello'),(902,'socio','OUT',unixepoch()-22800,'pannello');INSERT INTO auto_checkouts (out_id,in_id,member_id,estimated_at) VALUES (902,901,'socio',unixepoch()-22800);"
sql += "INSERT INTO activities (id,name,starts_at,capacity,status,verification_rule) VALUES ('att1','Serata giochi',unixepoch()+86400,10,'published','Presenza');"
sql += """INSERT INTO chore_types (id,name,description,path,xp,cheese,active) VALUES
  ('e2e-tavolo','Montare il tavolo','Prepara il tavolo per il laboratorio.','solidarieta',24,2,1),
  ('e2e-legacy','Riordinare la mensola','Rimetti a posto i materiali.','solidarieta',20,1,1);
  INSERT INTO chore_logs (chore_type_id,member_id,note) VALUES ('e2e-legacy','missioni','Richiesta precedente');"""
r = wrangler('d1', 'execute', 'DB', '--local', '--persist-to', STATE, '--command', sql)
assert r.returncode == 0, r.stdout + r.stderr

server = subprocess.Popen(['npx', 'wrangler', 'dev', '--local', '--port', str(PORT), '--persist-to', STATE], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
try:
    for _ in range(60):
        try:
            urllib.request.urlopen(BASE + '/api/status', timeout=2); break
        except Exception:
            time.sleep(1)
    else:
        sys.exit('wrangler dev non risponde')

    # pagina → testo che deve comparire
    member_pages = {'home': 'Prossime attività', 'calendario': 'Serata giochi', 'missioni': 'Missioni', 'comunita': 'Proposte e consultazioni',
                    'profilo': 'Il mio personaggio', 'impostazioni': 'Elimina il mio account', 'notifiche': 'Notifiche', 'privacy': 'privacy'}
    organizer_pages = {'referenti': 'In sede adesso', 'referenti/soci': 'Soci', 'referenti/attivita': 'Prossima assemblea',
                       'referenti/gioco': 'Da verificare', 'referenti/sede': 'Prima visita', 'impostazioni': 'Tag NFC all’ingresso'}
    failures = []
    shots = os.environ.get('E2E_SCREENSHOTS')
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for who, pages in (('socio', member_pages), ('referente', organizer_pages), (None, {'home': 'CCA SIEMMU', 'calendario': 'Serata giochi'})):
            ctx = browser.new_context(viewport={'width': 390, 'height': 844}, bypass_csp=True)
            if who:
                ctx.add_cookies([{'name': '__Host-cca_session', 'value': tokens[who], 'domain': 'localhost', 'path': '/', 'secure': True}])
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda e, errors=errors: errors.append(str(e)))
            for path, expected in pages.items():
                page.goto(f'{BASE}/#{path}')
                page.wait_for_function("document.querySelector('main')?.getAttribute('aria-busy')!=='true'", timeout=15000)
                page.wait_for_timeout(400)
                if shots: page.screenshot(path=f"{shots}/{who or 'ospite'}-{path.replace('/', '-')}.png", full_page=True)
                text = page.inner_text('main')
                if path == 'home' and (page.locator('main .world-map').count() or 'Esplora il paese' in text):
                    failures.append(f'{who or "ospite"}: la mappa è ancora nella Home')
                if expected.lower() not in text.lower():
                    failures.append(f'{who or "ospite"} #{path}: manca «{expected}»')
                if 'Errore interno' in text or 'Qualcosa è andato storto' in text:
                    failures.append(f'{who or "ospite"} #{path}: messaggio di errore nella pagina')
                for d in page.query_selector_all('dialog[open]'):
                    page.keyboard.press('Escape')
            failures += [f'{who or "ospite"}: errore JavaScript: {e}' for e in errors]
            ctx.close()
        # Uscita registrata in automatico: pop-up all'apertura del sito, «Va bene così» lo chiude e non torna
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, bypass_csp=True)
        ctx.add_cookies([{'name': '__Host-cca_session', 'value': tokens['socio'], 'domain': 'localhost', 'path': '/', 'secure': True}])
        page = ctx.new_page()
        page.goto(f'{BASE}/#home')
        page.wait_for_selector('dialog[open]', timeout=15000)
        if 'Uscita registrata in automatico' not in page.inner_text('dialog[open]'):
            failures.append('pop-up uscita automatica: testo mancante')
        page.click('dialog[open] [data-do=ok]')
        page.wait_for_function("!document.querySelector('dialog[open]')", timeout=5000)
        page.goto(f'{BASE}/#correggi-uscita')
        try:
            page.wait_for_function("document.querySelector('main')?.innerText.toLowerCase().includes('nessuna uscita da controllare')", timeout=15000)
        except Exception:
            failures.append('uscita automatica: ancora in sospeso dopo la conferma: ' + page.inner_text('main')[:300])
        ctx.close()
        # «Chi apre la sede»: si compila il modulo, la fascia compare nell'elenco e, senza nome, nella vetrina pubblica
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, bypass_csp=True)
        ctx.add_cookies([{'name': '__Host-cca_session', 'value': tokens['socio'], 'domain': 'localhost', 'path': '/', 'secure': True}])
        page = ctx.new_page()
        page.goto(f'{BASE}/#disponibilita')
        page.wait_for_selector('form[data-form="disp-add"]', timeout=15000)
        page.click('form[data-form="disp-add"] button')
        try:
            page.wait_for_function("document.querySelector('main')?.innerText.includes('Socio Prova')", timeout=10000)
        except Exception:
            failures.append('chi apre la sede: la disponibilità non compare dopo il salvataggio: ' + page.inner_text('main')[:300])
        ctx.close()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, bypass_csp=True)
        page = ctx.new_page()
        page.goto(f'{BASE}/#home')
        page.wait_for_function("document.querySelector('.opening-plan')", timeout=15000)
        plan = page.inner_text('.opening-plan')
        if '16:00' not in plan or 'Socio Prova' in page.inner_text('main'):
            failures.append('vetrina: orari reali mancanti o nome visibile: ' + plan[:200])
        page.goto(f'{BASE}/#paese')
        summary = page.get_by_text('Mappa interattiva del borgo', exact=True)
        expect(summary).to_be_visible()
        expect(page.locator('main .world-map')).to_be_hidden()
        summary.click()
        expect(page.locator('main .world-mobile-route')).to_be_visible()
        page.set_viewport_size({'width': 1280, 'height': 844})
        expect(page.locator('main .world-map')).to_be_visible()
        ctx.close()
        ctx = browser.new_context(service_workers='block', reduced_motion='reduce')
        ctx.add_cookies([{'name': '__Host-cca_session', 'value': tokens['missioni'], 'domain': 'localhost', 'path': '/', 'secure': True}])
        ctx.route('**/api/feedback/prompt', lambda route: route.fulfill(json={'due': False}))
        organizer = p.request.new_context(extra_http_headers={'Cookie': f'__Host-cca_session={tokens["referente"]}'})
        check_missions(ctx.new_page(), organizer)
        organizer.dispose()
        ctx.close()
        browser.close()
finally:
    os.killpg(server.pid, signal.SIGTERM)

if failures:
    print('\n'.join(failures)); sys.exit(1)
print('OK: pagine principali senza errori (socio, referente, ospite).')
