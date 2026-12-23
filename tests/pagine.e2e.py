"""Prova delle pagine in un browser vero (Chromium, telefono simulato) contro `wrangler dev` in locale.
Apre le pagine principali come socio e come referente e fallisce se compare un errore JavaScript
o se manca il contenuto atteso. Uso: python3 tests/pagine.e2e.py (serve `pip install playwright` + `playwright install chromium`)."""
import hashlib, os, re, secrets, signal, subprocess, sys, time, urllib.request
from datetime import datetime, timedelta
from pathlib import Path
from playwright.sync_api import TimeoutError as BrowserTimeout, expect, sync_playwright
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo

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

def check_chrome(page, who):
    expected = ['Scopri', 'Calendario', 'Area Soci', 'Missioni', 'Comunità'] if who else ['Scopri', 'Calendario', 'Spazio', 'Area Soci']
    nav = page.locator('#nav')
    page.goto(f'{BASE}/')
    page.get_by_role('heading', name='CCA SIEMMU', exact=True).wait_for()
    assert nav.locator('[aria-current="page"]').inner_text() == 'Scopri'
    assert page.locator('form[data-form="login"], #journey-bar, dialog[open]').count() == 0
    if not who:
        assert page.locator('[data-action="checkin"], [data-action="checkout"]').count() == 0
    member_controls = page.locator('#wallet-link, #notifications, #settings-link')
    assert member_controls.filter(visible=True).count() == 0, (who, member_controls.evaluate_all(
        'controls => controls.map(el => [el.id, el.hidden, getComputedStyle(el).display])'))
    page.get_by_role('link', name='Vai al contenuto').press('Enter')
    assert page.evaluate("document.activeElement.id") == 'main' and page.url == f'{BASE}/'
    nav.get_by_role('link', name='Area Soci', exact=True).click()
    if who:
        page.get_by_role('heading', name='Area Soci', exact=True).wait_for()
        more = page.locator('#member-more')
        expect(more.locator('a[href="#missioni"], a[href="#calendario"], a[href="#spazio"], [data-action="reserve"]')).to_have_count(0)
        profile = more.get_by_role('link', name='Profilo e avatar', include_hidden=True)
        expect(profile).to_be_hidden()
        expect(page.locator('#journey-bar, #feedback-box, dialog[open]')).to_have_count(0)
        more.locator(':scope > summary').press('Enter')
        more.get_by_text('Il mio profilo e il mio percorso', exact=True).press('Enter')
        expect(profile).to_be_visible()
        expect(page.locator('#wallet-link, #settings-link, #notifications').filter(visible=True)).to_have_count(0)
        staff = more.get_by_text('Per i referenti', exact=True)
        assert staff.is_visible() == (who == 'referente')
        if who == 'referente':
            staff.click()
            expect(more.get_by_role('link', name='Area referenti', exact=True)).to_be_visible()
            expect(profile).to_be_hidden()
    else:
        page.locator('form[data-form="login"]').wait_for()
    page.locator('.top .brand').click()
    page.get_by_role('heading', name='CCA SIEMMU', exact=True).wait_for()
    assert nav.locator('[aria-current="page"]').inner_text() == 'Scopri'
    for scheme in ('light', 'dark'):
        page.emulate_media(color_scheme=scheme, reduced_motion='reduce')
        for width in (320, 390, 483, 1280):
            page.set_viewport_size({'width': width, 'height': 844})
            page.goto(f'{BASE}/#home')
            selector = '#member-presence-action' if who else 'main .discover-venue a.btn'
            primary = page.locator(selector).first
            primary.wait_for(timeout=15000)
            links = nav.get_by_role('link')
            assert links.all_inner_texts() == expected, (who, scheme, width, links.all_inner_texts())
            assert nav.locator('[aria-current="page"]').inner_text() == ('Area Soci' if who else 'Scopri')
            box = nav.bounding_box()
            if width < 1000:
                assert abs(box['y'] + box['height'] - 844) <= 1, (who, scheme, width, box)
            for item in links.all():
                rect = item.bounding_box()
                assert min(rect['width'], rect['height']) >= 44, (who, scheme, width, item.inner_text(), rect)
                assert rect['x'] >= 0 and rect['x'] + rect['width'] <= width + 1
                assert float(item.evaluate("(el) => parseFloat(getComputedStyle(el).fontSize)")) >= 16
                if width == 483:
                    assert item.locator('.nav-label').evaluate("el => el.scrollWidth <= el.clientWidth + 1"), item.inner_text()
                foreground, background, icon, tile = item.evaluate("""el => {
                    const link = getComputedStyle(el);
                    return [link.color, el.hasAttribute('aria-current') ? link.backgroundColor
                        : getComputedStyle(el.closest('nav')).backgroundColor,
                        getComputedStyle(el.querySelector('[fill="#29251F"]')).fill,
                        getComputedStyle(el.querySelector('.nav-icon-tile')).backgroundColor];
                }""")
                assert contrast(foreground, background) >= 4.5, (scheme, item.inner_text(), foreground, background)
                assert contrast(icon, tile) >= 3, (scheme, item.inner_text(), icon, tile)
            links.first.focus()
            page.keyboard.press('Tab')
            focused = links.nth(1)
            assert focused.evaluate("(el) => el.matches(':focus-visible')")
            outline = focused.evaluate('(el) => getComputedStyle(el).outlineColor')
            surface = nav.evaluate('(el) => getComputedStyle(el).backgroundColor')
            assert contrast(outline, surface) >= 3, (scheme, outline, surface)
            assert primary.bounding_box()['height'] >= 48, (who, scheme, width, primary.bounding_box())
            if who:
                expect(page.locator('.member-page button:not(.secondary):visible, .member-page a.btn:not(.secondary):visible')).to_have_count(1)
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            for hovered in (False, True):
                if hovered:
                    primary.hover()
                fg, bg, radius = primary.evaluate("""el => {
                    const style = getComputedStyle(el);
                    return [style.color, style.backgroundColor, style.borderRadius];
                }""")
                assert contrast(fg, bg) >= 4.5 and radius == '12px', (scheme, hovered, fg, bg, radius)
    if who:
        page.goto(f'{BASE}/#mercato')
        expect(page.get_by_role('heading', name='Comunità', exact=True)).to_be_visible()
        assert page.url == f'{BASE}/#comunita'
        expect(page.locator('.community-exchanges a[href="#banca"]')).to_be_visible()
        expect(page.locator('.community-exchanges a[href="#putia"]')).to_be_visible()
        expect(page.locator('a[href="#mercato"]')).to_have_count(0)
        expect(page.locator('.community-more a[href="#trofei"]')).to_be_hidden()
        if who == 'socio':
            colors = set()
            for path, label in [('calendario', 'Calendario'), ('home', 'Area Soci'), ('missioni', 'Missioni'), ('comunita', 'Comunità'), ('profilo', 'Profilo')]:
                page.goto(f'{BASE}/#{path}')
                heading = page.get_by_role('heading', name=label, exact=True)
                expect(heading).to_be_visible()
                foreground, background = heading.evaluate('''el => [getComputedStyle(el).color, getComputedStyle(el.closest('header')).backgroundColor]''')
                assert contrast(foreground, background) >= 4.5, (path, foreground, background)
                colors.add(background)
            assert len(colors) == 5, colors
        page.goto(f'{BASE}/#assemblea')
        page.get_by_role('heading', name='Assemblea e decisioni', exact=True).wait_for()
        assert page.locator('#nav [aria-current="location"]').inner_text() == 'Comunità'

def check_discovery(page, member):
    now = int(time.time())
    def activity(id, name, offset, public=1, mode='open', available=5):
        return {'id': id, 'name': name, 'starts_at': now + offset, 'public_event': public,
                'access_mode': mode, 'available': available, 'capacity': 5,
                'description': 'Indicazioni specifiche nella descrizione.', 'verification_rule': 'Presenza'}

    events = [
        activity('tardi', 'Quarto evento', 4 * 86400),
        activity('passato', 'Evento concluso', -86400),
        activity('interno', 'Incontro interno', 3600, public=0),
        activity('pieno', 'Evento al completo', 3 * 86400, mode='booking', available=0),
        activity('aperto', 'Evento ad accesso libero', 86400),
        activity('prenota', 'Laboratorio su prenotazione', 2 * 86400, mode='booking', available=1),
    ]
    address = 'Corso Francesco Crispi 34, San Giovanni Gemini'
    status = {'open': True, 'count': 8}
    today = datetime.now(ZoneInfo('Europe/Rome')).date()
    days = [{'date': (today + timedelta(days=offset)).isoformat(),
             'slots': [{'from': '16:00', 'to': '20:00'}] if offset in (0, 7) else []}
            for offset in range(14)]
    page.route('**/api/activities', lambda route: route.fulfill(json={'activities': events}))
    page.route('**/api/status', lambda route: route.fulfill(json=status))
    page.route('**/api/orari', lambda route: route.fulfill(json={'days': days}))
    page.route('**/api/space/visit', lambda route: route.fulfill(json={'visit': {'address': address}}))
    page.set_viewport_size({'width': 320, 'height': 844})
    page.clock.install()
    page.goto(f'{BASE}/#scopri')
    venue = page.get_by_role('region', name='Oggi in sede')
    venue.wait_for()
    assert 'Aperto ora' in venue.inner_text() and 'persone dentro' not in venue.inner_text()
    expect(venue.locator('[data-opening-today]')).to_have_text('16:00–20:00')
    week = venue.get_by_role('region', name='Orari dei prossimi 7 giorni')
    expect(week).to_be_visible()
    expect(week.get_by_role('listitem')).to_have_count(7)
    assert week.locator('time').evaluate_all("dates => dates.map(date => date.dateTime)") == [day['date'] for day in days[1:8]]
    expect(week.get_by_role('listitem').last).to_contain_text('16:00–20:00')
    directions = venue.get_by_role('link', name='Indicazioni per la sede').get_attribute('href')
    assert parse_qs(urlparse(directions).query)['destination'] == [address]
    feed = page.get_by_role('region', name='Prossimi eventi pubblici')
    assert feed.get_by_role('heading', level=3).all_inner_texts() == [
        'Evento ad accesso libero', 'Laboratorio su prenotazione', 'Evento al completo'
    ]
    assert feed.locator('time[datetime]').count() == 3
    assert feed.get_by_role('link', name='Indicazioni', exact=True).count() == 3
    assert feed.get_by_role('link', name='Controlla la disponibilità').is_visible()
    assert page.get_by_text('Altro su Cca Siemmu', exact=True).is_visible()
    assert page.locator('main .world-map').count() == 0
    expect(page.get_by_role('button', name='Menu rapido', exact=True)).to_have_count(0)
    assert page.locator('.discover-page').evaluate('el => el.scrollWidth <= el.clientWidth + 1')
    shots = os.environ.get('E2E_SCREENSHOTS')
    if shots and not member:
        page.screenshot(path=os.path.join(shots, 'scopri-eventi.png'), full_page=True)
    status['open'] = False
    days[1]['slots'] = [{'from': '15:30', 'to': '18:30'}]
    page.clock.fast_forward(31_000)
    venue.get_by_text('Chiuso al momento').wait_for()
    expect(week.get_by_role('listitem').first).to_contain_text('15:30–18:30')
    status['open'] = True
    page.clock.fast_forward(31_000)
    venue.get_by_text('Aperto ora', exact=True).wait_for()
    assert 'persone dentro' not in venue.inner_text()
    if member:
        expect(venue.get_by_role('button', name='Registra ingresso')).to_be_visible()
        feed.get_by_role('link', name='Vai alla prenotazione').click()
        expect(page.locator('#attivita-prenota')).to_be_focused()
        assert page.get_by_role('button', name='Prenota un posto').is_visible()
    else:
        expect(venue.get_by_role('link', name='Accedi per registrare ingresso o uscita')).to_have_attribute('href', '#accedi/scopri')
        contact = feed.get_by_role('link', name='Chiedi come partecipare')
        assert contact.get_attribute('href').startswith('mailto:')
        feed.get_by_role('link', name='Vedi l’appuntamento').click()
        expect(page.locator('#attivita-aperto')).to_be_focused()
    events[:] = []
    page.goto(f'{BASE}/#scopri')
    feed.get_by_text('Non ci sono ancora eventi pubblici in programma.', exact=False).wait_for()
    page.unroute('**/api/activities')
    page.route('**/api/activities', lambda route: route.fulfill(status=503, json={'error': 'Non disponibile'}))
    page.reload()
    feed.get_by_role('button', name='Riprova').wait_for()

def check_presence(page, route, action_id):
    page.goto(f'{BASE}/#{route}')
    action = page.locator(f'#{action_id}')
    expect(action).to_have_text('Registra ingresso')
    if route == 'scopri/presenza':
        expect(action).to_be_focused()
    action.press('Enter')
    checkin = page.get_by_role('dialog', name='✓ Sei in sede!')
    expect(checkin).to_be_visible()
    assert page.request.get(f'{BASE}/api/checkin').json()['inside']
    if route == 'home':
        expect(checkin.get_by_role('link', name='Scegli una missione')).to_have_count(0)
        expect(checkin).to_contain_text('puoi registrare l’uscita da questa pagina')
    checkin.get_by_role('button', name='Va bene' if route == 'home' else 'Chiudi').press('Enter')
    expect(action).to_have_text('Registra uscita')
    expect(action).to_be_focused()
    action.press('Enter')
    checkout = page.get_by_role('dialog', name='✓ Uscita registrata')
    expect(checkout).to_be_visible()
    assert not page.request.get(f'{BASE}/api/checkin').json()['inside']
    checkout.get_by_role('button', name='Va bene').press('Enter')
    expect(action).to_have_text('Registra ingresso')
    expect(action).to_be_focused()


def check_calendar(page):
    page.set_viewport_size({'width': 320, 'height': 844})
    page.goto(f'{BASE}/#calendario')
    event = page.get_by_role('link', name='Vedi Serata giochi')
    expect(event).to_be_visible()
    expect(page.locator('.calendar-list .btn, .calendar-list button')).to_have_count(0)
    expect(page.get_by_role('heading', name='Assemblea dei giovani')).to_be_hidden()
    expect(page.locator('.calendar-page')).to_have_count(1)
    assert page.locator('.calendar-page').evaluate('el => el.scrollWidth <= el.clientWidth + 1')
    filters = page.get_by_role('navigation', name='Filtra gli appuntamenti')
    assert filters.evaluate('el => getComputedStyle(el).position') == 'static'
    filters.get_by_role('link', name='Accesso libero').press('Enter')
    expect(filters.get_by_role('link', name='Accesso libero')).to_be_focused()
    expect(event).to_have_count(0)
    filters.get_by_role('link', name='Tutti').click()
    event.click()
    heading = page.get_by_role('heading', name='Serata giochi', level=1)
    expect(heading).to_be_focused()
    expect(page.get_by_role('link', name='Indicazioni stradali')).to_be_visible()
    expect(page.get_by_role('button', name='Annulla prenotazione')).to_be_hidden()
    page.get_by_role('button', name='Prenota un posto').press('Enter')
    feedback = page.get_by_role('dialog', name='✓ Richiesta inviata')
    expect(feedback.get_by_text('Un referente deve ancora confermare il posto.', exact=False)).to_be_visible()
    with page.expect_download() as downloaded:
        feedback.get_by_role('link', name='Aggiungi al calendario').click()
    calendar = Path(downloaded.value.path()).read_bytes().decode('utf-8')
    assert 'SUMMARY:[In attesa di conferma] Serata giochi\r\n' in calendar
    assert 'STATUS:TENTATIVE\r\n' in calendar and re.search(r'DTSTART:\d{8}T\d{6}Z\r\n', calendar)
    feedback.get_by_role('button', name='Chiudi').press('Enter')
    expect(heading).to_be_focused()
    expect(page.get_by_text('Richiesta in attesa di conferma', exact=True)).to_be_visible()
    expect(page.get_by_role('button', name='Annulla prenotazione')).to_be_hidden()
    page.get_by_text('Altro', exact=True).click()
    expect(page.get_by_role('button', name='Annulla prenotazione')).to_be_visible()
    page.get_by_role('link', name='Tutti gli appuntamenti').click()
    filters.get_by_role('link', name='Le mie prenotazioni').click()
    expect(event).to_be_visible()
    event.click()
    expect(heading).to_be_focused()
    page.locator('.calendar-detail').get_by_text('Altro', exact=True).click()
    page.get_by_role('button', name='Annulla prenotazione').click()
    page.get_by_role('dialog', name='Confermi l’operazione?').get_by_role('button', name='Conferma').click()
    expect(page.get_by_role('button', name='Prenota un posto')).to_be_visible()


def check_profile(page):
    page.set_viewport_size({'width': 320, 'height': 844})
    page.goto(f'{BASE}/#profilo')
    profile = page.locator('.profile-page')
    character = profile.get_by_role('region', name='Il mio personaggio')
    trophy = character.get_by_role('link', name='Ultimo trofeo ottenuto Di casa')
    expect(trophy).to_be_visible()
    expect(character.locator('.rpg-portrait .avatar')).to_be_visible()
    expect(character.get_by_role('progressbar', name='Progresso del livello')).to_be_visible()
    totals=page.request.get(f'{BASE}/api/auth/me').json()['totals']
    expect(character.locator('.rpg-resource strong').nth(0)).to_have_text(str(totals['xp']))
    expect(character.locator('.rpg-resource strong').nth(1)).to_have_text(str(totals['cheese']))
    assert profile.evaluate('el => el.scrollWidth <= el.clientWidth + 1')
    expect(page.get_by_text('Fiamma della settimana', exact=True)).to_have_count(0)
    expect(page.get_by_role('heading', name=re.compile('Le mie missioni|Il baule del borgo', re.I))).to_have_count(0)
    journal = profile.locator('#learning-journal')
    skills = profile.locator('details').filter(has_text='Percorso delle competenze')
    interests = profile.locator('details').filter(has_text='I miei interessi')
    for panel in [journal, skills, interests]:
        expect(panel.locator('summary')).to_be_visible()
        assert not panel.evaluate('el => el.open')
        assert panel.locator('summary').bounding_box()['height'] >= 44

    trophy.press('Enter')
    expect(page.get_by_role('heading', name='Di casa', exact=True)).to_be_focused()
    collection = page.get_by_role('region', name='La tua collezione')
    trophies = page.request.get(f'{BASE}/api/trophies').json()['trophies']
    expect(collection.get_by_role('progressbar')).to_have_attribute('value', str(sum(t['earned'] for t in trophies)))
    assert page.locator('.trophy-page').evaluate('el => el.scrollWidth <= el.clientWidth + 1')
    earned_button = page.get_by_role('button', name='Apri il trofeo: Di casa', exact=True)
    earned_button.press('Enter')
    earned_dialog = page.get_by_role('dialog', name='Di casa', exact=True)
    expect(earned_dialog).to_be_visible()
    expect(earned_dialog.get_by_role('button', name='Condividi trofeo')).to_be_visible()
    page.keyboard.press('Escape')
    expect(earned_dialog).to_have_count(0)
    expect(earned_button).to_be_focused()
    locked_button = page.get_by_role('button', name='Come si sblocca: Quasi di famiglia', exact=True)
    locked_button.click()
    locked_dialog = page.get_by_role('dialog', name='Quasi di famiglia', exact=True)
    expect(locked_dialog.get_by_role('progressbar')).to_have_attribute('max', '15')
    expect(locked_dialog.get_by_role('button', name='Condividi trofeo')).to_have_count(0)
    locked_dialog.get_by_role('button', name='Chiudi').click()
    expect(locked_button).to_be_focused()
    page.route('**/api/my/progress', lambda route: route.fulfill(json={'counts': {'studio': 1, 'creativita': 4, 'socialita': 5, 'cittadinanza': 0, 'solidarieta': 2}, 'attended': 0, 'firstVisitCompleted': True}))
    page.goto(f'{BASE}/#profilo')
    expect(skills.locator('.rpg-skill-total')).to_contain_text('7 / 15 corone')
    expect(skills.locator('.rpg-skill-mini:visible')).to_have_count(5)
    skills.locator('summary').press('Enter')
    expect(skills.get_by_role('listitem')).to_have_count(5)
    expect(skills.locator('.rpg-crown.is-earned')).to_have_count(7)
    expect(skills.locator('.rpg-skill-row[data-skill="socialita"] .rpg-crown.is-earned')).to_have_count(3)
    assert profile.evaluate('el => el.scrollWidth <= el.clientWidth + 1')
    for scheme in ('light', 'dark'):
        page.emulate_media(color_scheme=scheme, reduced_motion='reduce')
        for crown in skills.locator('.rpg-crown:visible').all():
            fg, bg = crown.evaluate("el => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]")
            assert contrast(fg, bg) >= 4.5, (scheme, fg, bg)
    page.emulate_media(color_scheme='light', reduced_motion='no-preference')
    skills.get_by_role('link', name='Vedi il percorso completo').press('Enter')
    expect(page.get_by_role('heading', name='Percorso delle competenze', exact=True)).to_be_focused()
    expect(page.locator('.rpg-skill-path .rpg-crown.is-earned')).to_have_count(7)
    expect(page.get_by_text('Fiamma della settimana', exact=True)).to_have_count(0)

    page.goto(f'{BASE}/#profilo')
    interests.locator('summary').press('Enter')
    interests.get_by_role('checkbox', name='Studio e conoscenza').check()
    interests.get_by_role('button', name='Salva interessi').click()
    expect(page.locator('#banner')).to_contain_text('Interessi salvati.')
    expect(interests.get_by_role('checkbox', name='Studio e conoscenza')).to_be_checked()
    character.get_by_role('link', name='Modifica personaggio').click()
    expect(page.locator('#avatar-settings-title')).to_be_focused()
    expect(page.get_by_role('button', name='Cornice Ulivo')).to_be_visible()
    page.get_by_role('button', name='Cornice Ulivo').click()
    expect(page.get_by_role('button', name='Cornice Ulivo')).to_have_attribute('aria-pressed', 'true')

    page.locator('#nav').get_by_role('link', name='Area Soci', exact=True).click()
    expect(page.get_by_role('region', name='Fiamma della settimana')).to_be_visible()
    page.locator('#member-more > summary').press('Enter')
    page.locator('#member-personal > summary').press('Enter')
    page.get_by_role('link', name='Diario Youthpass').click()
    expect(journal.locator('summary')).to_be_focused()
    goal = journal.get_by_label('Che cosa voglio imparare?')
    goal.fill('Ascoltare meglio il gruppo.')
    journal.get_by_role('button', name='Salva la mia riflessione').click()
    expect(page.locator('#banner')).to_contain_text('Riflessione salvata')
    page.reload()
    expect(goal).to_have_value('Ascoltare meglio il gruppo.')
    page.goto(f'{BASE}/#profilo')
    expect(goal).to_be_hidden()

    page.route('**/api/team-quests', lambda route: route.fulfill(json={'badges': [
        {'quest_id': 'gruppo', 'name': 'Il gruppo in azione', 'awarded_at': int(time.time())}
    ]}))
    page.reload()
    character.get_by_role('link', name='Ultimo trofeo ottenuto Il gruppo in azione').click()
    expect(page.get_by_role('heading', name='Il gruppo in azione', exact=True)).to_be_focused()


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
    expect(choice.get_by_role('group', name='Ricompensa base dopo la verifica').get_by_text('24 XP', exact=True)).to_be_visible()
    expect(page.get_by_role('region', name='Riepilogo missioni').get_by_role('progressbar')).to_be_visible()
    choice.get_by_role('button', name='Prendi in carico').press('Enter')
    expect(page.locator('#mission-running')).to_be_focused()
    expect(running.get_by_text('In corso', exact=True)).to_be_visible()
    expect(running.locator('.quest-steps .is-done')).to_have_count(1)
    expect(running.locator('.quest-steps [aria-current="step"]')).to_have_count(1)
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
    rows = waiting.locator('.mission-task-list > .mission-task')
    assert rows.count() == 2, rows.all_inner_texts()
    request = rows.filter(has_text='Montare il tavolo')
    expect(request.get_by_text('In attesa di verifica', exact=True)).to_be_visible()
    expect(request.locator('.quest-steps .is-done')).to_have_count(2)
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
    expect(completed.locator('.quest-steps .is-done')).to_have_count(3)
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
sql += """INSERT INTO trophies_awarded (member_id,trophy_id,awarded_at) VALUES
  ('socio','cca',unixepoch()-86400),('socio','casa',unixepoch()-3600);
  INSERT INTO joy_rewards (member_id,kind,ref,payload,seen_at)
  VALUES ('socio','bundle','profile-e2e','{"prize":"ulivo"}',unixepoch());"""
# La settimana precedente ha due presenze sovrapposte (150 minuti reali).
rome_now = datetime.now(ZoneInfo('Europe/Rome'))
monday = (rome_now - timedelta(days=rome_now.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
last_week = int((monday - timedelta(days=7)).timestamp())
sql += f"""INSERT INTO accessi(member_id,direction,at,source) VALUES
 ('socio','IN',{last_week+3600},'pannello'),('socio','OUT',{last_week+9000},'pannello'),
 ('referente','IN',{last_week+5400},'pannello'),('referente','OUT',{last_week+12600},'pannello');
 INSERT INTO trophies_awarded(member_id,trophy_id,awarded_at) VALUES ('missioni','cca',{last_week+3600});
 INSERT INTO awards(member_id,source,ref,title,cheese) VALUES ('socio','scambio','putia-e2e','Premio prova',10);
 INSERT INTO rewards(id,name,description,cost,quantity,art) VALUES
 ('e2e-shop','Taccuino di prova','Un premio per il test.',2,1,'book'),
 ('e2e-soldout','Premio esaurito','Scorte finite.',1,0,'star'),
 ('e2e-locked','Premio raro','Da conquistare.',5000,1,'crown');"""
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
    member_pages = {'home': 'Orari della sede', 'calendario': 'Serata giochi', 'missioni': 'Missioni', 'comunita': 'Idee e proposte',
                    'profilo': 'Il mio personaggio', 'impostazioni': 'Elimina il mio account', 'notifiche': 'Notifiche', 'privacy': 'privacy', 'guida-notifiche': 'Piero'}
    organizer_pages = {'referenti': 'In sede adesso', 'referenti/soci': 'Soci', 'referenti/attivita': 'Prossima assemblea',
                       'referenti/gioco': 'Da verificare', 'referenti/sede': 'Prima visita', 'impostazioni': 'Tag NFC all’ingresso'}
    failures = []
    shots = os.environ.get('E2E_SCREENSHOTS')
    with sync_playwright() as p:
        browser = p.chromium.launch()
        public = p.request.new_context()
        assert public.get(f'{BASE}/api/achievement-board').status == 404
        recap = public.get(f'{BASE}/api/recap/weekly')
        assert recap.ok
        data = recap.json()
        assert data['start'] == last_week and data['end'] == int(monday.timestamp())
        assert data['openingMinutes'] >= 150 and data['trophies'] >= 1, data
        assert set(data) == {'start', 'end', 'openingMinutes', 'activities', 'missions', 'trophies'}
        public.dispose()
        for who, pages in (('socio', member_pages), ('referente', organizer_pages),
                           (None, {'home': 'CCA SIEMMU', 'calendario': 'Serata giochi', 'spazio': 'Lo spazio',
                                   'paese': 'CCA SIEMMU', 'tv': 'Orari dei prossimi 7 giorni'})):
            ctx = browser.new_context(viewport={'width': 390, 'height': 844}, bypass_csp=True)
            if who:
                ctx.add_cookies([{'name': '__Host-cca_session', 'value': tokens[who], 'domain': 'localhost', 'path': '/', 'secure': True}])
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda e, errors=errors: errors.append(str(e)))
            for path, expected in pages.items():
                page.goto(f'{BASE}/#{path}')
                try:
                    page.wait_for_function("""expected => {
                        const main = document.querySelector('main');
                        return main?.getAttribute('aria-busy') !== 'true' && main?.innerText.toLowerCase().includes(expected);
                    }""", arg=expected.lower(), timeout=15000)
                except BrowserTimeout:
                    failures.append(f'{who or "ospite"} #{path}: manca «{expected}»')
                if shots: page.screenshot(path=f"{shots}/{who or 'ospite'}-{path.replace('/', '-')}.png", full_page=True)
                text = page.inner_text('main')
                if 'Errore interno' in text or 'Qualcosa è andato storto' in text:
                    failures.append(f'{who or "ospite"} #{path}: messaggio di errore nella pagina')
                for d in page.query_selector_all('dialog[open]'):
                    page.keyboard.press('Escape')
                assert page.locator('.mu-launch, .world-menu-launch, #world-menu, [data-world-menu]').count() == 0
                assert page.get_by_role('button', name='Menu rapido', exact=True).count() == 0
                assert not re.search('bacheca dei traguardi|bacheca pubblica|ruota del giorno|u paisi crisci', text, re.I)
                assert page.locator('main .world-map, main a[href="#paese"], main [data-action="spin-wheel"]').count() == 0
                if path == 'paese':
                    assert page.url == f'{BASE}/#scopri'
            failures += [f'{who or "ospite"}: errore JavaScript: {e}' for e in errors]
            ctx.close()
        for who in (None, 'socio', 'referente'):
            ctx = browser.new_context(service_workers='block')
            if who:
                ctx.add_cookies([{'name': '__Host-cca_session', 'value': tokens[who], 'domain': 'localhost', 'path': '/', 'secure': True}])
            ctx.add_init_script("localStorage.setItem('cca-autoout-later', Date.now());")
            ctx.route('**/api/feedback/prompt', lambda route: route.fulfill(json={'due': False}))
            check_chrome(ctx.new_page(), who)
            if who in (None, 'socio'):
                check_discovery(ctx.new_page(), who == 'socio')
            ctx.close()
        # L'uscita automatica è raggiungibile con un link e resta correggibile.
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, bypass_csp=True)
        ctx.add_cookies([{'name': '__Host-cca_session', 'value': tokens['socio'], 'domain': 'localhost', 'path': '/', 'secure': True}])
        page = ctx.new_page()
        page.goto(f'{BASE}/#home')
        correction = page.get_by_role('link', name='Controlla l’uscita registrata in automatico')
        expect(correction).to_be_visible()
        expect(page.locator('dialog[open]')).to_have_count(0)
        correction.click()
        page.get_by_role('button', name='Va bene così').click()
        expect(page.get_by_role('heading', name='Area Soci', exact=True)).to_be_visible()
        expect(correction).to_have_count(0)
        page.goto(f'{BASE}/#correggi-uscita')
        try:
            page.wait_for_function("document.querySelector('main')?.innerText.toLowerCase().includes('nessuna uscita da controllare')", timeout=15000)
        except Exception:
            failures.append('uscita automatica: ancora in sospeso dopo la conferma: ' + page.inner_text('main')[:300])
        ctx.close()
        ctx = browser.new_context(service_workers='block', reduced_motion='reduce')
        ctx.add_cookies([{'name': '__Host-cca_session', 'value': tokens['missioni'], 'domain': 'localhost', 'path': '/', 'secure': True}])
        ctx.route('**/api/feedback/prompt', lambda route: route.fulfill(json={'due': False}))
        organizer = p.request.new_context(extra_http_headers={'Cookie': f'__Host-cca_session={tokens["referente"]}'})
        check_missions(ctx.new_page(), organizer)
        organizer.dispose()
        ctx.close()
        # Gli orari inseriti da un altro fuso restano in ora italiana nella vetrina pubblica.
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, timezone_id='America/Santo_Domingo',
                                  service_workers='block')
        ctx.add_cookies([{'name': '__Host-cca_session', 'value': tokens['socio'], 'domain': 'localhost', 'path': '/', 'secure': True}])
        page = ctx.new_page()
        page.goto(f'{BASE}/#home')
        schedule = page.get_by_role('region', name='Orari della sede')
        expect(schedule).to_be_visible()
        assert schedule.evaluate("el => el.previousElementSibling.querySelector('h1').textContent") == 'Area Soci'
        expect(schedule.get_by_role('status')).to_be_visible()
        availability = schedule.get_by_role('link', name='Segna la tua disponibilità')
        expect(availability).to_be_in_viewport()
        availability.press('Enter')
        availability_form = page.locator('form[data-form="disp-add"]')
        tomorrow_in_rome = datetime.now(ZoneInfo('Europe/Rome')).date() + timedelta(days=1)
        availability_form.locator('input[name="date"]').fill(tomorrow_in_rome.isoformat())
        availability_form.locator('input[name="to"]').fill('15:00')
        save = availability_form.get_by_role('button', name='Salva disponibilità')
        save.click()
        expect(page.locator('#availability-error')).to_be_focused()
        expect(availability_form.locator('input[name="to"]')).to_have_attribute('aria-invalid', 'true')
        availability_form.locator('input[name="to"]').fill('20:00')
        save.click()
        confirmation = page.get_by_role('dialog', name='Disponibilità salvata')
        expect(confirmation).to_contain_text('dalle 16:00 alle 20:00')
        confirmation.get_by_role('button', name='Chiudi').click()
        expect(page.get_by_role('heading', name='Segna quando puoi aprire')).to_be_focused()
        expect(page.get_by_text('16:00–20:00', exact=False).filter(visible=True)).to_have_count(1)
        expect(page.get_by_text('Socio Prova', exact=False).filter(visible=True)).to_have_count(0)
        page.locator('#availability-more > summary').click()
        expect(page.get_by_text('16:00–20:00 · Socio Prova')).to_be_visible()
        page.locator('#nav').get_by_role('link', name='Area Soci', exact=True).click()
        schedule.get_by_text('Orari dei prossimi giorni', exact=True).click()
        expect(schedule.locator('.opening-plan')).to_contain_text('16:00–20:00')
        page.route('**/api/orari', lambda route: route.fulfill(status=503, json={'error': 'Non disponibile'}))
        page.reload()
        expect(schedule.get_by_text('Orari di oggi non disponibili', exact=True)).to_be_visible()
        ctx.close()

        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page()
        page.goto(f'{BASE}/#scopri')
        expect(page.get_by_role('region', name='Orari dei prossimi 7 giorni')).to_contain_text('16:00–20:00')
        launch = page.get_by_role('button', name='La settimana in Cca Siemmu')
        expect(launch).to_be_visible()
        expect(page.locator('dialog[open]')).to_have_count(0)
        launch.click()
        recap_dialog = page.get_by_role('dialog')
        expect(recap_dialog.get_by_role('heading', name='Ore di apertura')).to_be_visible()
        for heading in ('Attività vissute', 'Missioni verificate', 'Trofei conquistati'):
            recap_dialog.get_by_role('button', name='Avanti').click()
            expect(recap_dialog.get_by_role('heading', name=heading)).to_be_visible()
        page.keyboard.press('Escape')
        expect(recap_dialog).to_have_count(0)
        expect(launch).to_be_focused()
        assert 'Socio Prova' not in page.inner_text('main')
        page.goto(f'{BASE}/#calendario/att1')
        page.get_by_role('link', name='Accedi per prenotare').click()
        expect(page.locator('form[data-form="login"] input[name="next"]')).to_have_value('#calendario/att1')
        page.goto(f'{BASE}/#scopri')
        page.get_by_role('link', name='Accedi per registrare ingresso o uscita').click()
        expect(page.locator('form[data-form="login"] input[name="next"]')).to_have_value('#scopri/presenza')
        ctx.close()

        ctx = browser.new_context(service_workers='block', accept_downloads=True)
        ctx.add_cookies([{'name': '__Host-cca_session', 'value': tokens['socio'], 'domain': 'localhost', 'path': '/', 'secure': True}])
        ctx.route('**/api/feedback/prompt', lambda route: route.fulfill(json={'due': False}))
        check_calendar(ctx.new_page())
        check_profile(ctx.new_page())
        check_presence(ctx.new_page(), 'scopri/presenza', 'discover-presence-action')
        page = ctx.new_page()
        page.goto(f'{BASE}/#disponibilita')
        mine = page.locator('#availability-mine-summary')
        expect(mine).to_have_text('Le mie disponibilità (1)')
        mine.click()
        page.get_by_role('button', name='Rimuovi disponibilità di').click()
        page.get_by_role('dialog', name='Confermi l’operazione?').get_by_role('button', name='Conferma').click()
        removed = page.get_by_role('dialog', name='Disponibilità rimossa')
        removed.get_by_role('button', name='Va bene').click()
        expect(mine).to_have_text('Le mie disponibilità (0)')
        expect(mine).to_be_focused()
        ctx.close()
        # Account separato: due registrazioni uguali nello stesso secondo vengono scartate.
        ctx = browser.new_context(service_workers='block')
        ctx.add_cookies([{'name': '__Host-cca_session', 'value': tokens['referente'], 'domain': 'localhost', 'path': '/', 'secure': True}])
        check_presence(ctx.new_page(), 'home', 'member-presence-action')
        ctx.close()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', reduced_motion='reduce')
        ctx.add_cookies([{'name': '__Host-cca_session', 'value': tokens['socio'], 'domain': 'localhost', 'path': '/', 'secure': True}])
        page = ctx.new_page()
        page.goto(f'{BASE}/#putia')
        item = page.locator('.shop-item').filter(has_text='Taccuino di prova')
        expect(item.get_by_role('button', name='Riscatta Taccuino di prova')).to_be_visible()
        expect(page.locator('.shop-item').filter(has_text='Premio esaurito').get_by_role('button')).to_have_count(0)
        expect(page.locator('.shop-item').filter(has_text='Premio raro').get_by_role('button')).to_have_count(0)
        item.get_by_text('Dettagli', exact=True).click()
        expect(item.get_by_text('Un premio per il test.')).to_be_visible()
        item.get_by_role('button', name='Riscatta Taccuino di prova').click()
        page.get_by_role('dialog', name='Confermi l’operazione?').get_by_role('button', name='Conferma').click()
        confirmation = page.get_by_role('dialog', name='Premio riscattato!')
        expect(confirmation).to_be_visible()
        confirmation.get_by_role('button', name='Chiudi').click()
        expect(page.locator('#shop-redemptions')).to_contain_text('Taccuino di prova')
        page.locator('#shop-redemptions').get_by_role('button', name='Annulla').click()
        page.get_by_role('dialog', name='Confermi l’operazione?').get_by_role('button', name='Conferma').click()
        expect(item.get_by_role('button', name='Riscatta Taccuino di prova')).to_be_visible()
        ctx.close()
        browser.close()
finally:
    os.killpg(server.pid, signal.SIGTERM)

if failures:
    print('\n'.join(failures)); sys.exit(1)
print('OK: pagine principali senza errori (socio, referente, ospite).')
