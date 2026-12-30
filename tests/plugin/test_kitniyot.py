"""Who may eat a product on Passover, as the label says it.

    python3 tests/plugin/test_kitniyot.py
"""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path[:0] = [str(ROOT / "claude-plugin/skills/is-it-kosher/scripts"), str(ROOT / "tests/plugin")]
from kosherlib import dates, kitniyot  # noqa: E402
from test_answers import ask  # noqa: E402

rows = lambda text: [x.strip().replace("\\n", "\n") for x in text.replace("\n", "|").split("|") if x.strip()]

FOR = rows("""כשר לפסח קטניות|כשר לפסח לאוכלי קטניות|כשר לפסח. מכיל קטניות|קטניות. כשר לפסח תשפ״ז|Kosher for Passover - Kitniyot|Kosher for Passover for kitniyot eaters|Kosher for Passover. Contains kitniyos
כשר לפסח לאוכלי קטניות ולפתית|כשר לפסח קטניות פרווה|כשר לפסח פרווה. קטניות|כשר לפסח לאוכלי קטניות בלבד|כשר לפסח רק לאוכלי קטניות|כשר לפסח פרווה, לאוכלי קטניות|לכל ימות השנה כולל פסח לאוכלי קיטניות|כשר לפסח חלבי קטניות
Casher Le Pessach kitniot|Casher pour Pessa'h, pour les consommateurs de kitniot|CACHER POUR PESSAH. Mechil Kitniyot|KOSHER FOR PASSOVER PARVE – Lehorley Kitniot|Kosher for Passover le'ochlei kitniyos|Kosher para Pesaj para quienes comen kitniot
Kosher for Passover for those who eat kitniyot|Kosher for Passover for those who consume legumes|OU Kitniyot|O.U. Kitniyot|OU-Kitniyot Dairy|OU Kitniyot: Acceptable for those who consume kitniyot on Passover|Kosher for Passover, contains kitniyot|Kosher for Passover (kitniyot)
Kosher for Passover. Not for those who do not eat kitniyot|Kosher for Passover. Those who do not eat kitniyot should not use this product|כשר לפסח לאוכלי קטניות. יש לברור את הקטניות|כשר לפסח לספרדים האוכלים קטניות|כשר לפסח לאוכלי שמן קטניות|כשר לפסח מכיל חשש קטניות
כשר לפסח ללא חשש קטניות. כשר לפסח תשפ״ג לאוכלי קטניות
Kosher for Passover. Contains no chametz, contains kitniyot|Kosher for Passover, no chametz, contains kitniyot|Kosher for Passover, Non-Gebrokts, Contains Kitniyot|Kosher for Passover. Does not contain chametz, contains kitniyot|Kosher for Passover. No chametz and contains kitniyot
כשר לפסח. לא מכיל חמץ, מכיל קטניות|כשר לפסח ללא חשש חמץ, מכיל קטניות|כשר לפסח ללא שרויה, מכיל קטניות|Kosher for Passover - non gebrokts - kitniyot|כשר לפסח ללא חמץ - קטניות|כשר לפסח. ללא שרויה - קטניות|Kosher for Passover. Kitniyot - no chametz
Kosher for Passover. Made with non-GMO corn and kitniyot|Kosher for Passover. Contains: Kitniyot|כשר לפסח מכיל: קטניות|כשר לפסח מכיל מרכיבי קטניות|כשר לפסח המכיל קטניות|כשר לפסח לנוהגים לאכול קטניות|כשר לפסח לאוכלי אורז וקטניות|כשר לפסח לאוכלי אורז|כשר לפסח לאוכ' קטניות|כשר לפסח לאוכלי "קטניות"
Kosher for Passover for those who eat rice and kitniyot|Kosher for Passover for those who eat "Kitniyot"|כשר לפסח לאוכלי קטניות, אינו מכיל חמץ|Kosher for Passover for kitneyot eaters|Kosher for Passover. Contains soy (kitniyot)|Kosher para Pesaj. Contiene kitniot|כשר לפסח למי שאוכל קטניות
Kosher for Passover - Contains kitniyot - Free from gluten|Kosher for Passover\\nContains kitniyot\\nFree from gluten|Kosher for Passover, contains kitniyot free of gluten|Kosher for Passover Kitniyot - Free from gluten|Kosher for Passover - Kitniyot - Free range eggs|OU Kitniyot - Free of gluten and dairy
Kosher for Passover / No MSG / Kitniyot|KOSHER FOR PASSOVER / NO GLUTEN / KITNIYOT / DAIRY|KOSHER FOR PASSOVER / SANS GLUTEN / KITNIYOT|כשר לפסח / ללא גלוטן / קטניות|KOSHER FOR PASSOVER / KITNIYOT / NO GLUTEN|KOSHER FOR PASSOVER / FOR THOSE WHO EAT / KITNIYOT
כשר לפסח. מכיל לפתית וקטניות|כשר לפסח לאוכלי לפתית וקטניות|Kosher for Passover for those who eat canola and kitniyot|מכיל קטניות ולפתית|כשר לפסח. קטניות: כן
כשר לפסח תשפ״ד קטניות פרווה|כשר לפסח לאוכלי מצה עשירה וקטניות|Cacher Halavi pour pessah, Halav Israël, Kitiniot|כשר לפסח תשפ״ג, פרווה, קטניות, בהשגחת בד״צ בית יוסף|קטניות - מיוחד לתינוקות; ייצור מיוחד לפסח תשע״ח
כשר לפסח לאוכלי קטניות, לא מתאים לאשכנזים|Kosher for Passover for those who eat kitniyot, not for Ashkenazim|Kosher for Passover - contains kitniyot, not suitable for Ashkenazim|Kosher for Passover (contains kitniyot - not for Ashkenazim)|כשר לפסח. מכיל קטניות אך לא חמץ|Kosher for Passover for those who eat kitniyot, see side panel
כשר לאוכלי קטניות בפסח|Кошерно на Песах для тех, кто ест китнийот|KASHER LEPESSAH KITNIOT; כשר לפסח לאוכלי קטניות""")
CANOLA = rows("כשר לפסח לאוכלי לפתית|כשר לפסח מכיל לפתית, פרווה|כשר לפסח לאוכלי קנולה|כשר לפסח לאוכלי שמן קנולה|Kosher for Passover for those who eat canola oil|כשר לפסח ללא קטניות. מכיל שמן קנולה|No kitniyot. Contains canola oil|Casher pour Pessah. Sans kitniyot. Contient huile de colza|כשר לפסח חלבי, מכיל לפתית")
NONE = rows("""כשר לפסח ללא קטניות|כשר לפסח ללא חשש קטניות|כשר לפסח ללא כל חשש קטניות|נקי מקטניות|נקי מחשש קטניות|ללא תערובת קטניות|ללא רכיבי קטניות|בלי חשש של קטניות|לא מכיל קטניות|אינו מכיל קטניות|אין בו קטניות|ללא שרויה וללא קטניות
ללא שרויה וקטניות|גם לנמנעים מאכילת קטניות|ללא חשש kitniyot|כשר לפסח ללא kitniyot|Kosher for Passover without קטניות|Kosher for Passover no קטניות|Cacher pour Pessah sans kitniyot|Cacher pour Pessah, ne contient pas de kitniyot|Cacher pour Pessah sans kitniot ni chrouya
Cacher pour Pessah pour ceux qui ne consomment pas de kitniyot|Kosher lePesaj sin kitniot|Kosher lePesaj libre de kitniot|Kosher for Passover. No kitniyot|Kosher for Passover, kitniyot free|Kosher for Passover. No corn, soy or kitniyot|Free from all kitniyot|contains no kitniyot|non-kitniyot
Does not contain any legumes or kitniyot|Zero kitniyot|Kosher for Passover, kitniyot: none|Kosher for Passover also for those who refrain from kitniyot|No chametz or kitniyot|No gebrokts or kitniyos|For those who do not eat kitniyot
Contains no chametz, contains no kitniyot|Kosher for Passover - for non-kitniyot eaters|Kosher for Passover. Doesn't contain kitniyot|Contains neither chametz nor kitniyot|no rice, corn, soy, or other kitniyot|No legumes (kitniyot)|Kosher for Passover for all, including those who do not eat kitniyot|Kosher for Passover, no kitneyot
כשר לפסח ללא חמץ, קטניות ושרויה|כשר לפסח ללא מרכיבי קטניות|ללא קטניות, אינו מכיל חמץ|ללא קטניות לאוכלי שרויה|Kosher para Pesaj sin kitniot|Kasher para Pessach sem kitniyot|Kosher per Pesach, senza kitniyot|Кошер на Песах, без китниёт|Kosher for Passover, non-gebrokts, non-kitniyot|No gebrokts, no kitniyot
Kosher for Passover, no kitniyot, contains milk|כשר לפסח ללא קטניות, מכיל חלב|Kosher for Passover. May contain nuts - no kitniyot|No peanuts, tree nuts, soy or kitniyot|Kosher for Passover. No corn syrup, soy or kitniyot|Free from: gluten, soy, kitniyot|No kitniyot or kitniyot derivatives|Not made with kitniyot|Kosher for Passover w/o kitniyot
כשר לפסח. ללא: גלוטן, סויה, קטניות|כשר לפסח. ללא קטניות ונגזרות קטניות|כשר לפסח. אינו מכיל לא חמץ ולא קטניות|כשר לפסח, אין בו חשש חמץ ולא חשש קטניות|כשר לפסח: כן. קטניות: לא|Casher pour Pessah sans 'hametz ni kitniyot|Ne contient ni gluten ni kitniyot|Convient à ceux qui ne mangent pas de kitniyot
Кошерно для Песаха. Без хамеца и китнийот|Кошерно на Песах для тех, кто не ест китнийот|KOSHER FOR PASSOVER / NO KITNIYOT / DAIRY|כשר לפסח\\nללא חשש\\nקטניות|CACHER LE PESSAH PAS DE KITNIOT|כשר לפסח תשפ״ה ללא חשש קטניות|כשל״פ תשפ״ה לא מכיל קטניות
כל הרכיבים נבדקו במיוחד לפסח ללא חשש קטניות|כשר לפסח ולכל ימות השנה ללא חשש לקטניות|בהשגחת בד״ץ רבנות ירושלים למהדרין ללא חשש קטניות|כשר לפסח פרווה בהשגחת הרבנות רמלה. ללא חשש קטניות|כשר לפסח ללא חשש קטניות באישור הרבנות הראשית לישראל|כשר לפסח ללא חשש קטניות ולכל ימות השנה|כשר לפסח ללא קטניות לא שרויה|כשר לפסח ללא חשש קטניות ללא חשש טבל ושביעית
כשר לפסח ללא חשש קטניות, יבול חו״ל|מצות כשרות לפסח ללא חשש קטניות|כשר לפסח תשפ״ו בהשגחת הרבנות שומרון ללא חשש קטניות""")
UNSAID = rows("""כשר לפסח|כשר לפסח. מכיל סויה|מארז קטניות|תבשיל קטניות|לא מתאים לאוכלי קטניות|Not acceptable for those who eat kitniyot on Passover|Unsuitable for those who eat kitniyot on Passover|May not be used by those who eat kitniyot on Passover|Not OU Kitniyot
If you eat kitniyot on Passover, consult your rabbi|Many Sephardim eat kitniyot on Passover|During Passover, kitniyot are not eaten by Ashkenazim|Only when bearing the OU Kitniyot symbol|Look for the OU Kitniyot symbol|OU Kitniyot only when marked|Our hummus is also available with OU Kitniyot certification
Kosher for Passover for those who eat kitniyot only when marked P
Kosher for Passover. Non-GMO rice, beans and kitniyot|Kosher for Passover. No preservatives, vegan and kitniyot|כשר לפסח. ללא צבעי מאכל, עשוי מאורז וקטניות|No kitniyot except canola|No kitniyot (except canola)|No kitniyot other than canola oil|Contains no kitniyot apart from soy lecithin
כשר לפסח ללא קטניות למעט קנולה|כשר לפסח ללא קטניות מלבד קנולה|כשר לפסח ללא קטניות חוץ משמן קנולה|כשר לפסח. ללא קטניות (למעט לציטין סויה)|This product is not kitniyot-free|Not free of kitniyot|Not guaranteed kitniyot-free|This product may not be kitniyot-free|כשר לפסח. המוצר אינו נקי מקטניות
Also available without kitniyot|Look for our kitniyot-free version|Not all flavors are kitniyot-free|כשר לפסח. ניתן להשיג גם ללא קטניות|May contain kitniyot|עלול להכיל קטניות|May contain legumes|No kitniyot. May contain legumes|ללא קטניות. עלול להכיל קטניות
ללא שמן קטניות|ללא קמח קטניות|No kitniyot oil|Kosher for Passover, No MSG & Kitniyot|Kosher for Passover. No corn, kitniyot
Kosher for Passover. No kitniyot or gebrokts, except canola oil|No kitniyot ingredients except for canola oil|Kitniyot free, with the exception of canola oil|No kitniyot, only canola oil|Contains no kitniyot, though it contains corn syrup|כשר לפסח. ללא קטניות ושרויה למעט שמן לפתית|כשר לפסח ללא קטניות, אך מכיל לציטין סויה|No kitniyot. Except canola
Casher pour Pessah. Sans kitniyot à l'exception de l'huile de colza|Casher pour Pessah. Sans kitniyot, hormis l'huile de colza|Sans kitniyot, mais contient de la lécithine de soja|Кошерно на Песах. Без китнийот, кроме рапсового масла|Кошерно на Песах. Без китнийот, за исключением масла канолы
Kosher for Passover. Contains rice, no other kitniyot|Contains rice. No other kitniyot|Contains quinoa. No other kitniyot|כשר לפסח. מכיל אורז ללא קטניות אחרות|כשר לפסח. מכיל סויה. אינו מכיל קטניות אחרות
Kosher for Passover. Kitniyot-free if marked with a star|Kitniyot free when bearing the OU-P|No kitniyot only when marked|Kosher for Passover. Kitniyot free?|Is it kitniyot free? Ask your rabbi|Items marked with a dot contain no kitniyot|Products with a blue lid contain no kitniyot|Blue label = kitniyot free|Virtually kitniyot free
כשר לפסח. ללא קטניות רק עם מדבקה|כשר לפסח. ללא קטניות כשמסומן בלבד|כשר לפסח. ללא קטניות בכפוף לסימון|No kitniyot, if marked
Kosher for Passover. No kitniyot in the vanilla flavor|The vanilla flavor contains no kitniyot|Vanilla only: kitniyot free|Seasoning packet contains no kitniyot|No kitniyot in the coating|כשר לפסח. רק טעם וניל ללא קטניות|כשר לפסח. הציפוי ללא קטניות|Contains kitniyot-free citric acid|Ingredients: sugar, citric acid (kitniyot-free), salt
Made on kitniyot-free equipment|Made in a kitniyot-free facility|כשר לפסח. מיוצר בקו ללא קטניות|Kitniyot-free line available|Kitniyot-free products available at our website|Great with kitniyot-free crackers|Kitniyot-free recipe on back|כשר לפסח. קיים גם בגרסה ללא קטניות|כשר לפסח. בקרוב גם ללא קטניות|כשר לפסח. מתכון ללא קטניות בגב האריזה
Casher pour Pessah. Existe aussi sans kitniyot|Egalement disponible sans kitniyot|Kosher para Pesaj. También disponible sin kitniot|Кошерно на Песах. Есть также без китнийот|No kitniyot information available|No kitniyot certification|No kitniyot guarantee
כשר לפסח. מכיל לפתית וסויה|כשר לפסח. מכיל שמן קנולה וסויה|Kosher for Passover. Contains canola and soybean oil|Contains canola oil and corn syrup
[...] ערלה ושביעית; [...] קטניות; kosher for passover|כש[ר] לפסח ל[...]טניות; חלבי""")

# Whole labels beside a circled U, by what the answer has to say: "?": kitniyot not known; "-": nothing is said of Passover, or not plainly; "none": no kitniyot; "eat": for those who eat kitniyot; "- over": a Passover that is over; CHECK: a warning in the headline; NOT: not for Passover.
LABELS = {
    "?": rows("""Kosher for Passover. Other flavors - no kitniyot|Kosher for Passover. Also available:\\nNo kitniyot|Kosher for Passover. Try our other flavors, no kitniyot|Kosher for Passover. Look for the green label - no kitniyot
Kosher for Passover. Green cap – no kitniyot|Kosher for Passover. New version - no kitniyot|כשר לפסח. קיים גם בגרסה מיוחדת, ללא קטניות|כשר לפסח. להשיג גם - ללא קטניות|כשר לפסח. בטעם וניל - ללא קטניות|כשר לפסח. באריזה הירוקה, ללא קטניות
כשר לפסח. הציפוי - ללא קטניות|Casher pour Pessah. Existe aussi - sans kitniyot|Кошер на Песах. Другие вкусы - без китнийот|המוצר כשר לפסח|מוצר כשר לפסח|Kosher for Passover. Use only if seal is intact
Kosher for Passover. Use only if cap is sealed|Kosher for Passover. Serve only with milk|כשר לפסח. רק מרכיבים טבעיים|… Kosher for Passover|…כשר לפסח|Chocolate bar … · Kosher for Passover|כשר לפסח. לא נקי מחשש קטניות
כשר לפסח. המוצר לא ללא קטניות|כשר לפסח. לא נבדק ללא קטניות|Kosher for Passover. No kitniyot. Contains soy|Kosher for Passover. No kitniyot. Ingredients: sugar, corn syrup, soy lecithin|כשר לפסח ללא קטניות. מכיל: סויה, חלב
כשר לפסח ללא קטניות. רכיבים: סוכר, לציטין סויה|Kosher for Passover. No kitniyot*. *Except canola oil|כשר לפסח. עלול להכיל בוטנים, קטניות|כשר לפסח. עלול להכיל: אגוזים, שומשום, קטניות|Kosher for Passover. May contain nuts, kitniyot
Kosher for Passover. May contain traces of milk, kitniyot|Peut contenir : lait, kitniyot. Casher pour Pessah|Kosher for Passover. Made on shared equipment with kitniyot|Kosher for Passover. Made in a facility with kitniyot
כשר לפסח. מיוצר במפעל המכיל קטניות|כשר לפסח. מיוצר בקו עם קטניות|Kosher for Passover. No kitniyot. Made on equipment shared with kitniyot|כשר לפסח תשפ"ו ותשפ"ז|כשר לפסח לשנים תשפ"ו ותשפ"ז|Kosher for Passover 5786 and 5787
Kosher for Passover 2026 & 2027|כשר לפסח תשפ…|כשר לפסח, שמן זית כתית מעולה מסיק תשפ"ו|כשר לפסח, מסיק תשפ"ו|תמרים כשרים לפסח, גדיד תשפ"ו|כשר לפסח, קטיף תשפ"ו|כשר לפסח, תוצרת שנת תשפ"ו|כשר לפסח, פרי שנת תשפ"ו|כשר לפסח. לא מכיל קנולה
כשר לפסח. אינו מכיל קנולה|OU-P, no gebrokts|OU-P Non-Gebrokts|OU-P, contains no gluten|Kasher para Pésaj|Kosher para Pésaj|Кошер ле-Песах|Кошер ле Песах"""),
    "-": rows("""במוצר הכשר לפסח ללא קטניות|במוצר הכשר לפסח אין קטניות|במוצר כשר לפסח, ללא קטניות|בכשרות לפסח: ללא קטניות|המוצר הכשר לפסח אינו מכיל קטניות|במוצרים הכשרים לפסח ללא קטניות|The Kosher for Passover product contains no kitniyot
In the Kosher for Passover product: no kitniyot|מכיל סויה. במוצר הכשר לפסח אין סויה|מכיל סויה, במוצר הכשר לפסח שמן דקלים|לציטין (סויה, במוצר הכשר לפסח חמניות)|אלרגנים: סויה (לא במוצר הכשר לפסח)
רכיבים: סוכר, קורנפלור (עמילן תפוחי אדמה במוצר הכשר לפסח)|מכיל גלוטן. המוצר הכשר לפסח ללא גלוטן|המוצר הכשר לפסח מסומן במדבקה|חפשו את המוצר הכשר לפסח|כשר לפסח. רק כאשר מוטבע על האריזה|כשר לפסח. רק כשמוטבע על הפקק
כשר לפסח. בתנאי שמוטבע על האריזה "כשר לפסח"|כשר לפסח. רק כשמודפס על המכסה|כשר לפסח. רק אם מופיע הכיתוב "כשר לפסח" על הפקק|כשר לפסח. רק באריזות המסומנות|כשר לפסח. בתוקף רק עם מדבקת הרבנות|כשר לפסח. רק עם פקק צהוב
Kosher for Passover. Only when printed on the cap|Kosher for Passover. Only when so indicated on package|Kosher for Passover. Only when it says so on the cap|Kosher for Passover. Only with yellow cap|Kosher for Passover - yellow cap only
Kosher for Passover. Must bear P symbol|Kosher for Passover. Must have a P next to the OU|Kosher for Passover. Without the sticker it is not valid|Kosher for Passover (kitniyot free) if marked with a P
Casher pour Pessah. Valable uniquement avec le cachet du Beth Din|Casher pour Pessah. Seulement si le bouchon est jaune|Кошер на Песах. Только при наличии наклейки|…ot Kosher for Passover|…t Kosher for Passover, no kitniyot
[..]t kosher for Passover|…נו כשר לפסח|[...]נו כשר לפסח|…א כשר לפסח|אינ… כשר לפסח|This product is … kosher for Passover|המוצר … כשר לפסח ללא קטניות|Happy & Kosher Passover!|Have a happy and kosher Passover|Happy Kosher Passover!
Wishing you a happy, kosher Passover|A sweet and kosher Passover from our family to yours|A kosher Pesach to all our customers|No OU-P|Look for OU-P|not OU-P"""),
    "none": rows("""המוצר כשר לפסח ללא קטניות|מוצר כשר לפסח ללא קטניות|This product is Kosher for Passover, no kitniyot|Kosher for Passover. No kitniyot. Ingredients: cocoa beans, sugar|Kosher for Passover. No kitniyot. Contains milk. May contain soy
Kosher for Passover. No kitniyot. Contains no soy|Kasher para Pesaj. No contiene kitniot|Kosher para Pesaj. Este producto no contiene kitniot|Kasher para Pesaj, no contiene kitniot|Kosher per Pesach. Non contiene kitniot
Kosher para Pessach. Não contém kitniot|Kasher para Pesaj. No contiene jametz ni kitniot|Kasher para Pesaj sin jametz ni kitniot|Кошер на Песах. Не содержит китнийот|Kosher for Passover (kitniyot & gluten free)
Kosher for Passover. Kitniyot, gluten and dairy free|Kosher for Passover. Gluten, kitniyot, and dairy free|Kosher for Passover. Gluten & Kitniyot Free|Kosher for Passover. Gluten and kitniyot free|Kosher for Passover. Kitniyot/Gluten Free
Kosher for Passover. Soy, corn and kitniyot free|Kosher for Passover. No chametz, kitniyot, or gebrokts|Kosher for Passover. Free of gluten, kitniyot, and dairy|Kosher for Passover, Kitniyot-Free, Soy-Free
Kitniyot-free, corn-free, soy-free. Kosher for Passover|Kosher for Passover. No Kitniyot, Soy Free|Kosher for Passover • No Kitniyot • Gluten Free|Kosher for Passover • Gluten Free • Kitniyot Free
Kosher for Passover ★ No Kitniyot ★ Gluten Free|Kosher for Passover\\nKitniyos Free\\nGluten Free|כשר לפסח. אין קטניות במוצר|כשר לפסח. במוצר זה אין קטניות|כשר לפסח ללא קטניות כלל|כשר לפסח ללא קטניות ונגזרותיהן|כשר לפסח ללא קטניות וקנולה
כשר לפסח ללא קטניות וללא לפתית|כשר לפסח ללא קנולה וללא קטניות|כשר לפסח חלב ישראל ללא קטניות|כשר לפסח ללא חשש קטניות ו/או שרויה|Kosher for Passover with no kitniyot|Kosher for Passover. Made with no kitniyot
Kosher for Passover. No kitniyot in this product|Kosher for Passover Cholov Yisroel No Kitniyos|OU-P, No Kitniyot|OU-P No Kitniyot|OU-P - No Kitniyot|OU-P\\nNo Kitniyot"""),
    "CHECK/-": rows("""כשר לפסח לאוכלי קטניות. רק כשמוטבע על האריזה"""),
    "-/CHECK": rows("""Kosher for Passover (original flavor only), no kitniyot|Kosher for Passover: vanilla only. No kitniyot|כשר לפסח, טעם וניל בלבד, ללא קטניות|Kosher for Passover (plain flavor only)|Kosher for Passover - plain flavor only
Kosher for Passover: strawberry flavor only|כשר לפסח (בטעם וניל בלבד)|כשר לפסח - בטעם וניל בלבד|Kosher for Passover for kitniyot eaters (vanilla only)"""),
    "NOT/CHECK": rows("""This is not a kosher Passover product|Not a Kosher for Passover item"""),
    "- over": rows("""תשפ"ו כשר לפסח|5786 Kosher for Passover|Kosher for Passover • 5786|Kosher for Passover • Spring 2026|כשר לפסח. תשפ"ו|Kosher for Passover. 5786.|Kosher for Passover. No kitniyot. 5786|OU-P 5786|Kosher for Passover through April 2026
כשר לפסח תשפ"ו|Kosher for Passover 5786|כשר לפסח בהשגחת הרבנות חיפה תשפ"ו"""),
    "?/CHECK+": rows("""Kosher for Passover. Other flavors contain kitniyot|Kosher for Passover. Other varieties contain kitniyot|Kosher for Passover. Some flavors contain kitniyot|Kosher for Passover. Year-round version contains kitniyot
כשר לפסח. הגרסה לכל ימות השנה מכילה קטניות|כשר לפסח. קיים גם לאוכלי קטניות|כשר לפסח. קיימת גם גרסה לאוכלי קטניות"""),
    "eat": rows("""OU Kitniyot Acceptable for those who consume kitniyot on Passover|OU KITNIYOT (Acceptable for those who consume kitniyot on Passover)|OU KITNIYOT / Acceptable for those who consume kitniyot on Passover
OU KITNIYOT\\nAcceptable for those who consume kitniyot on Passover|OU Kitniyot, acceptable for those who consume kitniyot on Passover|Acceptable on Passover for those who consume kitniyot|For those who eat kitniyot on Passover
May be used on Passover by those who eat kitniyot|Kasher para Pésaj para quienes comen kitniot|Кошер ле Песах. Содержит китнийот|Kosher for Passover. Contains kitniyot and may contain nuts"""),
    "?/none": rows("""כשר לפסח. לא מכיל קנולה או קטניות"""),
}

OU, TRIANGLE, HAIFA = {"letters": "U", "shape": "circle"}, {"letters": "K", "shape": "triangle"}, {"shape": "oval", "hebrew": "הרבנות חיפה"}
EDA = {"shape": "other", "hebrew": 'בהשגחת הבד"ץ ירושלים העדה החרדית'}
YES = " — kosher for Passover for those who eat kitniyot"
TODAY = "2026-12-29"


def answer(*seals, **given):
    return ask(*seals, **{"passover": True, "today": TODAY, **given})


class Wording(unittest.TestCase):
    def test_who_may_eat_it(self):
        for texts, want in ((FOR, "kitniyot"), (CANOLA, "canola"), (NONE, "none"), (UNSAID, "")):
            for text in texts:
                with self.subTest(text):
                    self.assertEqual(kitniyot.who_eats(text), want)

    def test_a_condition_after_the_words(self):
        for text, yes in (("כשר לפסח לאוכלי קטניות", True), ("כשר לפסח רק לאוכלי קטניות", True), ("OU Kitniyot: Acceptable for those who consume kitniyot on Passover", True), ("כשר לפסח ללא קטניות", True),
                          ("Kosher for Passover for those who eat kitniyot only when marked P", False), ("כשר לפסח לאוכלי קטניות רק עם מדבקה", False),
                          ("Kosher for Passover for those who eat kitniyot certification pending", False), ("Kosher for Passover for those who eat kitniyot only with P seal", False),
                          ("Kosher for Passover for kitniyot eaters. Only with P symbol", False), ("Kosher for Passover. Only with P symbol", False), ("כשר לפסח. רק עם מדבקה", False), ("כשר לפסח לאוכלי קטניות. רק עם מדבקה", False),
                          ("כשר לפסח ללא קטניות בכפוף לאישור הרב", False), ("כשר לפסח בכפוף לחותמת", False), ('כשר לפסח תשפ"ז לאוכלי קטניות בלבד רק בחתימת המשגיח', False),
                          ("Kosher para Pesaj sin kitniot", True), ("Kasher para Pessach", True), ("Kosher per Pesach", True), ("Кошер на Песах", True), 
                          ("Kosher for Passover. Only natural ingredients", True), ("כשר לפסח. רק טבעי", True), ("כשר לפסח ללא קטניות, אינו מכיל חמץ", True), ("Not acceptable for those who eat kitniyot on Passover", False)):
            with self.subTest(text):
                self.assertEqual(kitniyot.passover_said(text), {"not": False, "yes": yes})

    def test_not_for_passover(self):
        for text in rows("""Не кошер на Песах|Não é kosher para Pessach|No es kosher para Pesaj|Este producto no es kosher para Pesaj. Sin kitniot|No está certificado kosher para Pesaj|Продукт не является кошерным на Песах|Non è kosher per Pesach
                כשר לפסח: לא|כשר לפסח - לא|כשר: כן. כשר לפסח: לא|כשר לפסח: לא. קטניות: כן|השגחת הבד״ץ [ל]א כולל פסח|[...]חת הבד״צ [...]כולל פסח|השגחת [הבד״צ] לא כ[ולל פסח]|רק לימות השנה"""):
            with self.subTest(text):
                self.assertEqual(kitniyot.passover_said(text), {"not": True, "yes": False})

    def test_no_plain_yes_for_passover(self):
        for text in rows("""Kosher for Passover. No kitniyot. Not valid without hologram|Kosher for Passover – not valid without P|Kosher for Passover. No kitniyot. Invalid without the P|כשר לפסח ללא קטניות. אין תוקף ללא הולוגרמה|כשר לפסח ללא קטניות. לא בתוקף ללא מדבקה
                Kosher for Passover in specially marked packages|Kosher for Passover with yellow cap|כשר לפסח בסימון P בלבד|כשר לפסח בפקק צהוב בלבד|Casher pour Pessah, sans kitniyot. Uniquement avec la vignette|Kosher para Pesaj solo con sello P. Sin kitniot|Кошерно на Песах только с наклейкой. Без китнийот|Кошерно на Песах только с печатью
                Pending Kosher for Passover certification|Kosher for Passover certification applied for|Formerly certified Kosher for Passover|KOSHER FOR PASSOVER / ONLY WHEN MARKED P|קיים גם כשר לפסח|קיימת גם גרסה כשרה לפסח|בגרסת כשר לפסח ללא קטניות|רק טעם וניל כשר לפסח|הבקבוק הגדול בלבד כשר לפסח
                Kosher for Passover for infants and the ill only|כשר לפסח לתינוקות ולחולים בלבד|כשר לפסח לחולים וזקנים|MAY BE USED FOR PASSOVER only when marked P"""):
            with self.subTest(text):
                self.assertFalse(kitniyot.passover_said(text)["yes"])

    def test_a_plain_yes_for_passover(self):
        for text in rows("""כשר פרוה לפסח לאוכלי קטניות|כשר פארווע לפסח|היין כשר למהדרין מן המהדרין לפסח ולכל השנה|כשר-לפסח|P PARVE; MAY BE USED FOR PASSOVER AND YEAR ROUND; Not a replacement for matzo at the Seder|KOSHER PARVE; FOR PASSOVER & YEAR ROUND|KFP|[כ]שר לפסח
                Only use if seal is intact. Kosher for Passover, no kitniyot|Kosher for Passover, no kitniyot. Only if safety seal is intact|כשר גם לפסח|NON-MEVUSHAL KOSHER FOR PASSOVER|Kosher for Passover. No kitniyot. Not a low calorie food|No GMO. Kosher para Pesaj|Kosher for Passover. Not suitable for vegans
                מאושר לאוכלי קטניות בלבד כשר לפסח|כשר לפסח. הכשרות בתוקף בצירוף הולוגרמה|Kosher for Passover. OU approved only when bearing OU hologram|KOSHER FOR PASSOVER / MEVUSHAL / KOSHER APPROVED ONLY WHEN BEARING OU HOLOGRAM STICKER"""):
            with self.subTest(text):
                self.assertEqual(kitniyot.passover_said(text), {"not": False, "yes": True})

    def test_the_year_after_the_words(self):
        for text, over in (('כשר לפסח לאוכלי קטניות תשפ"ו', True), ("כשר לפסח לאוכלי קטניות בלבד תשפ״ו", True), ('כשר לפסח לאוכלי קטניות לשנת תשפ"ו', True), ("תשפ״ו - כשר לפסח לאוכלי קטניות", True),
                           ("Kosher for Passover for those who eat kitniyot 2026", True), ("Kosher for Passover - Kitniyot 5786", True), ("OU Kitniyot 2026", True), ('כשר לפסח לאוכלי קטניות תשפ"ז', False),
                           ("בציר תשפ״ה כשר לפסח", False),
                           *((x, True) for x in rows("""כשר לפסח ולכל ימות השנה תשפ"ו|כשר לפסח פרווה תשפ"ו|כשר לפסח חלבי תשפ"ו|כשר לפסח למהדרין מן המהדרין תשפ"ו|כשר לפסח ללא חשש חמץ תשפ"ו|כשר לפסח לכל העדות תשפ"ו|כשר לפסח ה-תשפ"ו
                               Kosher for Passover Pareve 2026|Kosher for Passover Dairy 5786|Kosher for Passover and all year round 5786|כשר לפסח ללא חשש קטניות ושרויה תשפ"ו|כשר לפסח ללא חשש קטניות וחמץ תשפ"ו|כשר לפסח ללא קטניות וללא שרויה תשפ"ו
                               כשר לפסח לאוכלי קטניות פרווה תשפ"ו|Kosher for Passover, no kitniyot, non-gebrokts 2026
                               Kosher for Passover April 2026|Kosher for Passover season 2026|Kosher for Passover Nissan 5786|Kosher for Passover certified by OU 5786|כשר לפסח תשפו|כשר לפסח לשנת תשפו|כשר לפסח התשפ|Kosher for Pesach '26|Кошер на Песах 2026|Кошер на Песах תשפ״ו""")),
                           ("כשר לפסח תשפז", False), ("כשר לפסח תשעה ימים", False), ("Kosher for Pesach '27", False),
                           ("כשר לפסח בציר תשפ״ה", False), ("כשר לפסח, יין מבציר תשפ״ד", False), ("כשר לפסח, יבול שישית תשפ״ו", False), ("Kosher for Passover, vintage 2019", False), ("Kosher for Passover. Best before 2026", False)):
            with self.subTest(text):
                self.assertEqual(bool(dates.past_passover(text + " . " + kitniyot.without(text), TODAY)), over)
                headline = answer(OU, label=text)["headline"]
                if over:
                    self.assertNotIn("kosher for Passover", headline)
                elif "לאוכלי קטניות" in text:
                    self.assertTrue(headline.endswith(YES))

    def test_long_text(self):
        for bit in ("no ", "kitniyot ", "for those who eat ", "ללא חשש ", "corn, ", "לאוכלי ", "a"):
            kitniyot.passover_said((bit * 2500)[:5000] + " kitniyot"), kitniyot.who_eats((bit * 2500)[:5000] + " kitniyot")


def told(label):
    """What the answer says of Passover, as in LABELS."""
    out = answer(OU, label=label)
    headline, passover = out["headline"], out.get("passover", "")
    kinds = (("NOT", "NOT Kosher" in passover), ("CHECK+", headline.startswith("⚠️") and ("wording read" in passover or "means Kosher for Passover" in passover)), ("CHECK", headline.startswith("⚠️")), ("none", "no kitniyot" in headline),
             ("eat", "for those who eat" in headline), ("?", "(kitniyot not known)" in headline), ("-", True))
    return next(k for k, holds in kinds if holds) + " over" * ("is over" in passover)


class WholeLabels(unittest.TestCase):
    def test_what_the_answer_says(self):
        for want, labels in LABELS.items():
            for label in labels:
                with self.subTest(label):
                    self.assertIn(told(label), want.split("/"))

    def test_this_product_and_another(self):
        for label, want in (("מדובר במוצר כשר לפסח", "?"), ("אין מדובר במוצר כשר לפסח", "NOT"), ("לא מדובר במוצר כשר לפסח", "NOT"), ("במוצר כשר לפסח, ללא קטניות", "-")):
            with self.subTest(label):
                self.assertEqual(told(label), want)


class Answers(unittest.TestCase):
    def test_two_hechsherim_that_disagree_about_passover(self):
        """That one of them does not cover Passover takes nothing from what the label says of kitniyot."""
        out = answer(OU, label="כשר לפסח ללא חשש קטניות. השגחת הבד״ץ לא כולל פסח")
        self.assertIn("For Passover, rely only on the hechsher that covers it — the label says it has no kitniyot.", out["passover"])
        for words in ("כשר לפסח קטניות", "כשר לפסח לאוכלי קטניות בלבד", "Kosher for Passover, contains kitniyot"):
            out = answer(OU, label=words + ". השגחת הבד״ץ לא כולל פסח")
            self.assertTrue(out["headline"].startswith("⚠️"))
            self.assertIn("For Passover, rely only on the hechsher that covers it — for those who eat kitniyot.", out["passover"])

    def test_the_ways_to_leave_passover_out(self):
        for words in rows("""השגחת הבד״צ אינה כוללת את הפסח|השגחת הבד״צ לא חלה בפסח|השגחת הבד״צ אינה תקפה לפסח|בהשגחת הבד״צ בימות השנה בלבד|השגחת הבד״צ לכל ימות השנה בלבד|השגחת הבד״צ לכל ימות השנה חוץ מפסח
                בהשגחת הבד״צ לימות השנה, ובהשגחת הרבנות לפסח|לימות השנה בהשגחת הבד״צ. לפסח בהשגחת הרבנות|השגחת הבד״צ (לא לפסח)|הבד״צ אינו אחראי לפסח"""):
            with self.subTest(words):
                out = answer(EDA, {"shape": "circle", "hebrew": "הרבנות תל אביב-יפו"}, label=words + ". כשר לפסח לאוכלי קטניות")
                self.assertTrue(out["headline"].startswith("⚠️"))
                self.assertIn("For Passover, rely only on the hechsher that covers it — for those who eat kitniyot.", out["passover"])

    def test_which_one_leaves_passover_out(self):
        for seals, more in (([{**OU, "beside": "P"}, {**EDA, "status_words": "חוץ מפסח"}], {}), ([OU, {**HAIFA, "status_words": "לא כולל פסח"}], {"label": "כשר לפסח"}),
                            ([{**OU, "beside": "P"}], {"in_words": ["הרבנות חיפה לא כולל פסח"]})):
            with self.subTest(more, seals=seals):
                out = answer(*seals, **more)
                self.assertTrue(out["headline"].startswith("⚠️"))
                self.assertRegex(out["passover"], r"does not cover Passover \((Beth Din Zedek of Eda HaCharedith of Jerusalem|Rabbanut Haifa)\)")

    def test_a_p_beside_a_hechsher_that_leaves_passover_out(self):
        ou_p, eidah = {**OU, "beside": "P"}, {"name": "Beth Din Zedek of Eda HaCharedith of Jerusalem", "shape": "other"}
        for words in ("לא כולל פסח", "השגחת הבד״צ לא כולל פסח", "כשרות הבד״צ לא לפסח"):
            for seal, label in (({**eidah, "beside": words}, ""), (eidah, words))[:1 if words.startswith("לא") else 2]:     # by itself it is said of the product
                with self.subTest(words, label=label):
                    out = answer(ou_p, seal, label=label)
                    self.assertTrue(out["headline"].startswith("⚠️"))
                    self.assertIn("For Passover, rely only on the hechsher that covers it (kitniyot not known)", out["passover"])
                    self.assertNotIn("the package says it is not for Passover", out["say"])
                    self.assertEqual("(Beth Din Zedek" in out["passover"], not label)
        self.assertEqual(answer(ou_p, label="Not for Passover")["passover"], "label says NOT Kosher for Passover.")
        self.assertIn("NOT Kosher", answer(ou_p, {**eidah, "beside": "Not for Passover"})["passover"])

    def test_a_word_that_is_partly_cut_off(self):
        for words in ("כשר לפסח ל[...]טניות", "כשר לפסח. …ניות בלבד", "Kosher for Passover. Contains Kitn…"):
            with self.subTest(words):
                self.assertIn("(kitniyot not known) — the label mentions kitniyot, but not plainly", answer(OU, label=words)["passover"])

    def test_the_ou_kitniyot_symbol(self):
        for more in ({"status_words": "Kitniyot"}, {"beside": "Kitniyot"}, {"status_words": "OU Kitniyot"}, {"beside": "P", "status_words": "Kitniyot"}):
            with self.subTest(more):
                self.assertEqual(answer(dict(OU, **more))["headline"], "✅ Recommended — Orthodox Union" + YES)
        self.assertNotIn(YES, answer(OU, label="Look for the OU Kitniyot symbol")["headline"])
        self.assertNotIn(YES, answer(dict(TRIANGLE, status_words="Kitniyot"))["headline"])

    def test_whose_passover_wording_it_is(self):
        for more, whose in ((dict(status_words="כשר לפסח לאוכלי קטניות"), "for those who eat kitniyot"), (dict(status_words="Kosher for Passover"), "(kitniyot not known)")):
            out = answer(OU, dict(TRIANGLE, **more), label=more["status_words"])
            self.assertEqual(out["headline"], "✅ Recommended — Orthodox Union")
            self.assertIn(whose, out["passover"])
            self.assertTrue(out["passover"].endswith("That wording stands with Triangle K, not with Orthodox Union."))
        words = "כשר לפסח לאוכלי קטניות בהשגחת הרבנות חיפה"
        for given in ({"in_words": [words]}, {"label": words}):
            out = answer(OU, **given)
            self.assertEqual(out["headline"], "✅ Recommended — Orthodox Union")
            self.assertTrue(out["passover"].endswith("That wording stands with the supervision that the package names in words, not with Orthodox Union."))
        out = answer(OU, dict(TRIANGLE, status_words="כשר לפסח"), label="Kosher for Passover for those who eat kitniyot")        # the label says it of the product
        self.assertEqual(out["headline"], "✅ Recommended — Orthodox Union")
        self.assertTrue(out["passover"].endswith("nothing shows that Orthodox Union stands behind it for Passover too: ask a rabbi."))
        self.assertEqual(answer(OU, TRIANGLE, label="Kosher for Passover for those who eat kitniyot")["headline"], "✅ Recommended — Orthodox Union" + YES)

    def test_passover_wording_that_is_not_on_the_ou(self):
        """The label says Kosher for Passover, and something else on the package shows whose words those are."""
        eda, yes = dict(hebrew="בד״ץ העדה החרדית ירושלים", shape="circle"), " — kosher for Passover (kitniyot not known)"
        for beside in ("Passover", "Pesach", "For Passover", "P", "לפסח", "כל״פ", "Passover 2027", "Dairy Passover", "פרווה. לפסח", "לפסח תשפ״ז"):
            out = answer(OU, dict(TRIANGLE, beside=beside), label="Kosher for Passover")
            self.assertEqual(out["headline"], "✅ Recommended — Orthodox Union", beside)
            self.assertTrue(out["passover"].endswith("Another symbol on the package has Passover wording of its own, and nothing shows that Orthodox Union stands behind it for Passover too: ask a rabbi."), beside)
            if beside != "P":
                self.assertEqual(answer(OU, dict(eda, beside=beside), label="Kosher for Passover")["headline"], "✅ Recommended — Beth Din Zedek of Eda HaCharedith of Jerusalem" + yes)
        for words in ("Kosher for Passover certified by Badatz Eda Charedis", "כשר לפסח בהשגחת הרב כהן"):
            out = answer(OU, label="Kosher for Passover", in_words=[words])
            self.assertEqual(out["headline"], "✅ Recommended — Orthodox Union")
            self.assertTrue(out["passover"].endswith("The package names in words who supervises it for Passover, and nothing shows that Orthodox Union stands behind it for Passover too: ask a rabbi."))
        for others, words in (((dict(TRIANGLE, beside="Pareve"),), []), ((eda,), []), ((), ["Kosher for Passover certified by the Orthodox Union"]), ((), ["Kosher for Passover under rabbinical supervision"]),
                              ((), ["כשר לפסח בהשגחת ה-OU"]), ((), ["כשר לפסח בהשגחת ה-OU ארה״ב"]), ((), ["Cacher pour Pessah sous le contrôle de l'Orthodox Union"])):
            self.assertEqual(answer(OU, *others, label="Kosher for Passover", in_words=words)["headline"], "✅ Recommended — Orthodox Union" + yes)
        self.assertEqual(answer(dict(OU, beside="P"), TRIANGLE, label="Kosher for Passover")["headline"], "✅ Recommended — Orthodox Union" + yes)
        for words in ("כשר לפסח בהשגחת הבד״ץ", "כשר לפסח בהשגחת הבד״ץ ירושלים"):       # "the Badatz" is the one whose seal is there
            self.assertEqual(answer(eda, label="כשר לפסח", in_words=[words])["headline"], "✅ Recommended — Beth Din Zedek of Eda HaCharedith of Jerusalem" + yes)
            self.assertIn("nothing shows that Orthodox Union", answer(OU, label="כשר לפסח", in_words=[words])["passover"])
        self.assertNotIn("nothing shows that Orthodox Union", answer(dict(eda, status_words="השגחת הבד״צ לא כולל פסח"), dict(OU, beside="P"), label="כשר לפסח")["passover"])
        self.assertNotIn("nothing shows that Beth Din", answer(dict(eda, status_words="השגחת הבד״צ לא כולל פסח"), dict(OU, beside="P"), label="כשר לפסח")["passover"])
        for beside in ("לפסח", "Passover"):                     # alone, with no other wording on the label
            self.assertEqual(answer(dict(eda, beside=beside))["headline"], "✅ Recommended — Beth Din Zedek of Eda HaCharedith of Jerusalem" + yes)

    def test_a_hechsher_named_without_the_word_supervision(self):
        for label in ("כשר לפסח ללא קטניות, רבנות אשדוד", "Star-K Kosher for Passover", "KLBD Kosher for Passover, no kitniyot"):
            with self.subTest(label):
                out = answer(OU, label=label)
                self.assertEqual(out["headline"], "✅ Recommended — Orthodox Union")
                self.assertIn("not with Orthodox Union.", out["passover"])
        for label in ("OU Kosher for Passover", "Kosher for Passover Pareve. Product of Israel", "כשר לפסח פרווה תוצרת ישראל"):
            with self.subTest(label):
                self.assertTrue(answer(OU, label=label)["headline"].endswith(" — kosher for Passover (kitniyot not known)"))

        for label in ("Kosher for Passover, no kitniyot. Under the supervision of Rabbi A. Cohen", "Kosher for Passover, no kitniyot. Under the supervision of Rabbi A. Cohen, Kosher for Passover", "Rabbi A. Cohen, Kosher for Passover, no kitniyot", "בהשגחת הרב א. כהן, כשר לפסח ללא קטניות"):
            with self.subTest(label):
                self.assertEqual("no kitniyot" in answer(OU, label=label)["headline"], label.endswith("Cohen"))
        for label in rows("""מוצר זה כשר לפסח|יין זה כשר לפסח|KFP Kosher for Passover|Kosher for Passover under strict supervision|Kosher for Passover under rabbinical supervision|Kosher for Passover, those who do not eat kitniyot should consult a rabbi"""):
            with self.subTest(label):
                self.assertTrue(answer(OU, label=label)["headline"].endswith(" — kosher for Passover (kitniyot not known)"))

    def test_the_year_on_a_wine_is_its_vintage(self):
        for label in ("Kosher for Passover, 2023 vintage", "Kosher for Passover 2023 Cabernet Sauvignon", 'כשר לפסח יין אדום תשפ"ג'):
            for product, kind, vintage in (("Cabernet Sauvignon", "red wine", True), ("יין אדום", "", True), ("Matzah", "matzah", False)):
                with self.subTest(label=label, product=product):
                    out = answer(OU, label=label, product=product, product_type=kind)
                    self.assertEqual("a Passover that is over" not in out["passover"], vintage or "vintage" in label)

    def test_what_the_reader_understood(self):
        """The reader can say that wording in any language is about kitniyot. That never makes it "no kitniyot"."""
        for label in ("Kosher for Passover. Nur für Kitniot-Esser", "Kosher for Passover. No kitniyot", "Kosher for Passover"):
            self.assertEqual(answer(OU, label=label, label_says=["kitniyot"])["headline"], "✅ Recommended — Orthodox Union" + YES)

    def test_a_year_of_its_own(self):
        out = answer(dict(OU, status_words='כשר לפסח תשפ"ו'), dict(EDA, status_words='כשר לפסח תשפ"ז לאוכלי קטניות'))
        self.assertEqual(out["headline"], "✅ Recommended — Beth Din Zedek of Eda HaCharedith of Jerusalem" + YES)
        out = answer(dict(OU, status_words="כשר לפסח קטניות"), label="ייצור מיוחד כשר לפסח תשפ״ו. קטניות")
        self.assertEqual(out["headline"], "✅ Recommended — Orthodox Union")
        self.assertIn("a Passover that is over, תשפ״ו (spring 2026)", out["passover"])
        self.assertIn("a Passover that is over, תשפ״ו (spring 2026)", answer(OU, label="כשר לפסח תשפ״ו לאוכלי קטניות", passover=False)["say"])


if __name__ == "__main__":
    unittest.main()
