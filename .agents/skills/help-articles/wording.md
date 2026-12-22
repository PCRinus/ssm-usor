# Wording

Simplified technical Romanian: short sentences, one idea in each, one word for one thing. It follows the idea of ASD-STE100, which has no Romanian version, and the European Commission's guide „Redactare clară”.

## Sentences

- At most 20 words in an instruction and 25 in an explanation or a list item, not counting the citation.
- „Tu”, and the imperative for an instruction: „Alege postul.”, not „Se alege postul” or „Poți alege postul”.
- Present for what the app does, perfect compus for what has happened: „lucrătorul a semnat”.
- „Trebuie” is only for an obligation and „poți” only for a real choice. Advice is an imperative with its reason, not „e bine să”.
- Name who acts when it matters who: „angajatorul semnează”, not „se semnează”. „Se tipărește” and „se aplică” are fine when the app or the law is the obvious actor.
- In a step the condition comes first: „Dacă clientul are mai multe puncte de lucru, alege unul.” In an explanation, and in the sentence that opens a section, the answer comes first.
- Repeat the noun when „îl”, „o” or „acesta” could stand for two things. Otherwise the pronoun reads better.
- A verb for what a person does: „când semnezi”, not „la momentul semnării”. Short nouns people use stay: „la angajare”, „data semnării”.
- A document, a search or a law does not act like a person: „pe fișă apare funcția”, not „fișa tipărește funcția”; „poți căuta după nume”, not „căutarea citește numele”; „legea ia în calcul”, not „legea se uită la”.
- Say what to do rather than what to avoid. A legal prohibition stays a prohibition.
- „este”, not „e”. The other short forms of standard Romanian stay: „nu-l”, „scrie-l”, „într-o”.
- No em dash, no sentences chained with a semicolon. Parentheses hold a citation, a link, a document's number or an abbreviation at its first use.
- Quotes are „…”. Before a noun, a number takes „de” when its last two digits are 00 or 20 to 99: „30 de zile”, „100 de lucrători”, but „15 zile”, „101 lucrători”.

## One word for one thing

Never change a word for variety.

| Write                                                        | For                                                                                                     | Not                                   |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| lucrător                                                     | the client's person                                                                                     | angajat, salariat                     |
| angajare, angajator                                          | being hired, the client as the law sees it                                                              |                                       |
| post de lucru                                                | the job, as the app records it                                                                          | funcție, ocupație                     |
| funcția din contract                                         | the title in the employment contract                                                                    | funcție alone                         |
| punct de lucru                                               | an address of the client                                                                                | locație                               |
| loc de muncă                                                 | only where the law uses it: „instruire la locul de muncă”, the way to work, what a person is exposed to | a synonym for the two above           |
| instruire                                                    | SSM and SU training                                                                                     | instructaj                            |
| dosarul accidentului, dosarul de cercetare, dosarul importat | three different things; „dosarul” is enough once the section has named one                              | dosar alone at first mention          |
| pagină, tab, secțiune, fereastră, listă, meniu               | parts of the screen                                                                                     | filă, card, panou, dialog, casetă     |
| câmp / rând                                                  | what you fill in / what you only read                                                                   | one for the other                     |
| opțiune                                                      | a checkbox or a choice                                                                                  | căsuță, bifă                          |
| apasă                                                        | a button                                                                                                | dă clic pe, folosește                 |
| alege                                                        | an option, a tab, a menu entry                                                                          | selectează, optează                   |
| bifează, debifează                                           | a checkbox                                                                                              | marchează, activează                  |
| scrie                                                        | text in a field                                                                                         | introdu, trece, completează           |
| completează                                                  | a form or a sheet                                                                                       |                                       |
| deschide                                                     | a page, a window                                                                                        | accesează, mergi la                   |
| pentru că                                                    | a cause                                                                                                 | fiindcă, deoarece, întrucât           |
| dacă                                                         | a condition                                                                                             | în cazul în care, în situația în care |
| ca să, pentru a                                              | a purpose                                                                                               | în vederea, în scopul                 |
| email                                                        | as the app's fields write it                                                                            | e-mail, mail                          |

Name a status by its text, not by its colour. Name a button that has only an icon by what it does, in plain text: „meniul fișierului”, „butonul de descărcare”.

**The screen's word wins** in a bold name: the field **Loc de muncă** stays **Loc de muncă**, even if the sentence around it says „punct de lucru”.

**The law's word wins** where the reader meets it on paper or where the act means something else by it: „salariați” where the act counts salariați, „fișa individuală de instructaj în domeniul situațiilor de urgență” as the title of a document, „incapacitate temporară de muncă”, „a aviza”.

A new thing gets one word before it gets an article. Use the interface's word; if `CONTEXT.md` or this table does not have it, add it in the same pull request.

## Citations

In parentheses, at the end of the sentence they support, separated by semicolons: „(HG 1093/2006, anexa 1, pct. A.5; HG 1218/2006, anexa 4, nr. 18)”.

- The act: `HG 1425/2006`, `OMAI 163/2007`, `Legea 319/2006`, `OUG 17/2026`, `Codul muncii`, `Regulamentul (CE) 1907/2006`. No „nr.”, no dots in the number or in the abbreviation, also where `CONTEXT.md` or a document writes „H.G.”.
- The place: `art. 30 alin. (1) lit. g)`, `art. 121 și 122`, `art. 40–44`, `anexa 4, nr. 18`, `anexa 6, nota`.
- An article cited from HG 1425/2006 is one of its norme metodologice; say so only where the two could be confused.
- An order other than an OMAI names its issuer: „Ordinul ministrului muncii 3/2007”.

## Example

The „?” at **Noxe cancerigene**. The old section had 350 words and explained which words the app looks for:

> Un „fără” sau „non” se referă la toate pulberile numite după el, până la un cuvânt care schimbă sensul: „dar”, „însă”, „cu”, „conține” sau „inclusiv”. Așa, „fără azbest și cuarț” și „fără urme de azbest” nu opresc răspunsul […]

The new one has about 150:

> Apasă **Nu este cazul** când la locul de muncă nu există agenți cancerigeni. Altfel, scrie care sunt.
>
> La salvare, aplicația șterge răspunsul **Nu este cazul** dacă ai bifat un agent chimic cancerigen sau ai scris la pulberi:
>
> - azbest;
> - silice cristalină, de exemplu cuarț sau siliciu liber, ori silice fără formă precizată;
> - fibre ceramice refractare (HG 1218/2006, anexa 4, nr. 25);
> - praf de lemn, cu excepția celui provenit numai din rășinoase.
>
> Silicea amorfă, fumul de silice, carbura de siliciu, siliciul metalic și silicații, în afară de azbest, nu șterg răspunsul. Scrie-le cu numele lor. Dacă lemnul este numai de rășinoase, scrie specia, de exemplu „praf de lemn de brad”.
>
> Praful de lemn de esență tare este cancerigen (HG 1093/2006, anexa 1, pct. A.5; HG 1218/2006, anexa 4, nr. 18). Dacă este amestecat cu alt praf de lemn, valoarea-limită a esenței tari se aplică întregului amestec (HG 1218/2006, anexa 4, nota 3).

What stayed: the answer first, every substance that counts, every citation, and what does not count. What went: the synonyms the app also recognises, the list of softwood species, and how it reads „fără” and „non”. The rest of how it reads the text became two instructions about what to write.
