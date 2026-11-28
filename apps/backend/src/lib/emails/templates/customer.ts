import { button, link, paragraph, render } from "../layout"
import type { CustomerWelcomeEmailData, PasswordResetEmailData, RenderedEmail } from "../types"

/**
 * Account e-mails (specs/008-customer-accounts contracts/emails.md). Texts
 * await the manager's approval (docs/do-omowienia-z-managerem.md §6).
 */

const CONTACT_EMAIL = "catering@lapalettegarden.pl"

export function customerWelcome(data: CustomerWelcomeEmailData): RenderedEmail {
  return render("Witamy w La Palette Garden – Catering", [
    paragraph(data.first_name ? `Dzień dobry, ${data.first_name}!` : "Dzień dobry!"),
    paragraph(
      "Dziękujemy za założenie konta. Po zalogowaniu dane do zamówienia uzupełnią się same, a w koncie zobaczysz swoje zamówienia i zapytania."
    ),
    button("Przejdź do konta", data.links.account),
    link("Zobacz ofertę cateringu", data.links.shop),
    paragraph(`Jeśli to nie Ty zakładałeś konto, napisz do nas na ${CONTACT_EMAIL}.`),
  ])
}

export function passwordReset(data: PasswordResetEmailData): RenderedEmail {
  return render("Ustaw nowe hasło", [
    paragraph("Otrzymaliśmy prośbę o ustawienie nowego hasła do Twojego konta."),
    button("Ustaw nowe hasło", data.reset_url),
    paragraph(
      "Link jest ważny 15 minut. Jeśli nie prosiłeś o zmianę hasła, zignoruj tę wiadomość."
    ),
  ])
}
