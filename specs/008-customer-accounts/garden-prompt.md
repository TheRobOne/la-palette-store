# Prompt dla la-palette-garden: konta klientów (008)

Wklej poniższy tekst w sesji Claude Code otwartej w `~/git/la-palette-garden`.

---

Dodajemy opcjonalne konta klientów do sklepu pod `/catering` (`src/catering` + cienkie trasy w
`src/app/catering`). Backend (Medusa, repo `~/git/la-palette-store`, gałąź `008-customer-accounts`)
jest źródłem prawdy; front implementuje wyłącznie kontrakt API.

## Przeczytaj najpierw

- `AGENTS.md` i `src/catering/AGENTS.md` w tym repo (granice modułu, SDK Medusy tylko po stronie
  serwera, strony statyczne poza `/catering`).
- `~/git/la-palette-store/specs/008-customer-accounts/contracts/store-api.md`: **jedyny kontrakt**
  wywołań, kody błędów i komunikaty po polsku.
- `~/git/la-palette-store/specs/008-customer-accounts/spec.md`: historie US1–US6 i przypadki
  brzegowe.
- `~/git/la-palette-store/specs/008-customer-accounts/contracts/emails.md`: linki z e-maili
  (`/catering/konto`, `/catering/konto/nowe-haslo?token=…&email=…`).
- `~/git/la-palette-store/docs/do-omowienia-z-managerem.md` §6: teksty dla klienta. Bierz je
  stamtąd dosłownie; czekają na akceptację managera.
- `~/git/la-palette-store/.specify/memory/constitution.md`: zasady II, IV i VIII oraz sekcja
  Technology Stack → Customer authentication.

## Zasady, których nie wolno złamać

- Zakup jako gość działa dokładnie jak dziś. Konto nigdy nie jest wymagane do zamówienia ani do
  zapytania o termin na życzenie.
- Token klienta trzymamy tylko w ciasteczku httpOnly: `Path=/catering`, 30 dni, `Secure` na
  produkcji, `SameSite=Lax`. Dodaj je w `medusa/cookies.ts` obok ciasteczka koszyka. Token idzie do
  Store API jako `Authorization: Bearer` tylko z Server Components i Server Actions, razem z
  publishable key. Nigdy nie trafia do JS w przeglądarce.
- Strony katalogu zostają statyczne. Stan „zalogowany” czytamy po zamontowaniu, tak jak licznik
  koszyka (mała akcja lub route serwerowy zwracający np. `{ loggedIn, firstName }`).
- Wylogowanie usuwa ciasteczko tokenu i `_medusa_cart_id`.
- Front nie decyduje, które zamówienia są klienta. Pokazuje to, co zwróci backend.
- Bez własnego rate-limitu w kodzie. Ochronę zapewni reguła Vercel Firewall na stronach
  logowania i rejestracji; opisz ją tylko w notatkach wdrożeniowych.
- `konto` jest już w `RESERVED_CATEGORY_HANDLES`, sprawdź to.

## Etap 1: gotowe w backendzie, rób teraz

1. **Rejestracja** `/catering/konto/rejestracja` (kontrakt §1): e-mail, hasło (min. 8 znaków,
   walidacja w formularzu), imię, nazwisko, telefon opcjonalnie. Kolejność wywołań:
   register → `POST /store/customers` → login → zapis ciasteczka → przypięcie koszyka (§3).
   Przypadek tokenu bez `actor_id` obsłuż zgodnie z §1. Pole zgody marketingowej jest osobnym,
   domyślnie niezaznaczonym checkboxem. Na razie tylko je wyrenderuj; wysyłka zgody to etap 2.
   Możesz je schować za flagą, dopóki backend nie ma endpointu.
2. **Logowanie** `/catering/konto/logowanie`: jeden komunikat dla każdego błędu 401, po
   zalogowaniu przypięcie koszyka (§3) i powrót tam, skąd klient przyszedł (`?next=`, tylko
   ścieżki wewnątrz `/catering`).
3. **Reset hasła**: `/catering/konto/reset-hasla` (zawsze ten sam komunikat) i
   `/catering/konto/nowe-haslo` (token i e-mail z query, 401 → „Link wygasł. Poproś o nowy.”).
   Kontrakt §5.
4. **Wylogowanie** jako Server Action.
5. **Koszyk**: koszyk założony jako gość przypinamy przy logowaniu przez
   `POST /store/carts/{id}/customer`; 404 i koszyk już złożony ignorujemy. Nowe koszyki zalogowanego
   klienta tworzymy z tokenem.
6. **Strona konta** `/catering/konto` (tylko dla zalogowanych, w innym przypadku przekierowanie na
   logowanie). Dane profilu z `GET /store/customers/me?fields=*addresses`, edycja imienia,
   nazwiska i telefonu, zmiana hasła (§4). Zapisane dane do faktury: adres z
   `is_default_billing`, `company` i `metadata.nip`; backend odrzuca zły NIP komunikatem, który
   trzeba pokazać. Zapisany adres dostawy: `is_default_shipping`. Informacja, jak usunąć konto,
   według tekstu z §6 dokumentu dla managera (prośba mailem).
7. **Checkout**: prefill w `ContactStep` (e-mail, imię, nazwisko, telefon, dane do faktury, adres
   dostawy) oraz checkboxy „Zapisz dane do faktury w koncie” i „Zapisz adres dostawy w koncie”.
   Zapis robimy po złożeniu zamówienia (§4). Klient może zmienić e-mail w koszyku; zamówienie i
   tak należy do konta.
8. **Nagłówek**: link „Zaloguj się” lub „Moje konto” (stan czytany po zamontowaniu).

## Etap 2: czeka na backend (US3–US5), przygotuj tylko szkielet

- Lista i szczegóły zamówień: `GET /store/catering/me/orders` i `/me/orders/{id}` (§6–§7).
- Lista zapytań: `GET /store/catering/me/requests` (§8), link do istniejącej strony
  `/catering/zapytanie/{cart_id}`.
- Zgoda marketingowa: `POST /store/catering/customers/me/marketing-consent` (§4) przy rejestracji
  i jako przełącznik na koncie.
- Google (§2): przycisk, callback `/catering/konto/google`, wywołanie
  `POST /store/catering/customers/google` i `POST /auth/token/refresh`. Wymaga też klienta
  OAuth w Google Workspace i zmiennych środowiskowych w backendzie.

Te endpointy dziś zwracają 404. Nie implementuj ich logiki na zapas poza typami i pustymi
stanami UI.

## Środowisko

- Backend lokalnie: `pnpm dev` w `~/git/la-palette-store` (gałąź `008-customer-accounts`,
  `http://localhost:9000`). Staging nie ma jeszcze tej gałęzi.
- Sprawdź, czy `STORE_CORS` i `AUTH_CORS` w `.env` backendu obejmują origin dev-servera garden.
  Nie wypisuj ani nie kopiuj wartości z `.env`.
- Wygląd stron biorę ze stylu istniejących stron `/catering` (formularze checkoutu).

## Sposób pracy

Zacznij w plan mode i zapisz plan w `docs/plans/customer-accounts.md`. Rób etap 1 małymi krokami
z testami, jakie repo już ma. Na koniec zaktualizuj `src/catering/AGENTS.md`: sekcję o
ciasteczkach i auth, nowe trasy i zasadę tokenu tylko po stronie serwera. Nie commituj ani nie
pushuj bez mojej zgody.
