import type {
  ContractBlock,
  ContractContent,
  ContractEntry,
  ContractGroup,
  ContractSection,
} from "@/lib/cheer/contract-content"

/**
 * The original 2026-2027 contract. It is version 1 in
 * migrations/20261210_cheer_contract.sql, and is only shown directly until
 * that migration runs. Later wording changes are made from the dashboard, so
 * do not edit this text.
 */

type NewBlock = ContractBlock extends infer Block
  ? Block extends ContractBlock
    ? Omit<Block, "id">
    : never
  : never

function section(id: string, title: string, blocks: NewBlock[]): ContractSection {
  return {
    id,
    title,
    blocks: blocks.map((block, index) => ({ id: `${id}-${index + 1}`, ...block }) as ContractBlock),
  }
}

const paragraph = (text: string, bold = false): NewBlock => ({ type: "paragraph", text, bold })
const heading = (text: string, large = false): NewBlock => ({ type: "heading", text, large })
const bullets = (...items: string[]): NewBlock => ({ type: "list", items })
const callout = (tone: "pink" | "green", title: string, text: string): NewBlock => ({
  type: "callout",
  tone,
  title,
  text,
})
const toEntries = (pairs: [label: string, text: string][]): ContractEntry[] =>
  pairs.map(([label, text]) => ({ label, text }))
const details = (title: string, ...pairs: [label: string, text: string][]): NewBlock => ({
  type: "details",
  title,
  entries: toEntries(pairs),
})
const groups = (layout: "grid" | "table", ...lists: [title: string, items: string[]][]): NewBlock => ({
  type: "groups",
  layout,
  groups: lists.map(([title, items]): ContractGroup => ({ title, items })),
})
const costs = (...rows: [item: string, amount: string, notes?: string][]): NewBlock => ({
  type: "table",
  columns: ["Item", "Amount", "Due / Notes"],
  rows: rows.map(([item, amount, notes]) => [item, amount, notes ?? ""]),
  centered: false,
})

export const defaultContractContent: ContractContent = {
  title: "Limitless Cheer Co.",
  subtitle: "2026-2027 Season Contract",
  sections: [
    section("vision", "Vision & Goals", [
      paragraph(
        "Our program works to build athletes who are strong and confident by progressing their abilities in a positive and encouraging environment. We strive to build athletes with positive character and will work to help build quality core values through our love for the sport of competitive cheer."
      ),
    ]),
    section("about", "About Us", [
      paragraph(
        "Welcome to year two of Limitless Cheer Co! We are so extremely excited to be here and cannot thank you enough for choosing us and trusting us with your children. Athletes of all skill levels are welcome and will have a spot on a team!"
      ),
    ]),
    section("staff", "Meet the Staff", [
      {
        type: "profiles",
        entries: toEntries([
          [
            "Kelsey Ramsey - Owner/Coach",
            "Kelsey’s cheer background extends back 15 years, when she began cheering in elementary school. She began gymnastics at the age of 5 and joined Fusion at the age of 13. She was trained by Fusion staff at the age of 16 and worked as a gymnastics instructor for 2 years. Before owning Limitless, she coached junior high cheer at Tell City.",
          ],
          [
            "Hannah Myler - Coach",
            "Hannah has been with Fusion for 16 years. She began as a student at the age of 7 and later became a junior coach. After high school, she stayed with the gym and has coached both gymnastics and cheer. She is very educated in stunting, tumbling, and routine formations.",
          ],
          [
            "Kayla Parker - Coach",
            "Kayla’s cheer background extends back to a very young age. She began tumbling with Fusion in 2014 and later joined the competitive cheer team. Later, she came back to coach. Kayla is an expert in stunting, routine counts, and routine formations.",
          ],
          [
            "Cami Boling - Coach",
            "Cami began cheer and gymnastics at a young age. She has been with the gym for over 10 years and has participated as both a gymnast and a competitive cheerleader. Cami is very knowledgeable in all aspects of competitive cheer and is our novice/tiny teams expert.",
          ],
          [
            "Lanie Mullis - Coach",
            "Lanie began cheer and gymnastics as a child. She was a junior coach here at LCC and has decided to continue her coaching journey with us. Lanie is knowledgeable in basing grips as well as routine timing.",
          ],
          [
            "Madison Newby - Coach",
            "Madison was new to coaching last season but is not new to competitive cheerleading. With her positive attitude, she brings knowledge in timing, routine counts, and several years of competitive cheer experience.",
          ],
          [
            "Junior Coaches",
            "You may see some of our athletes helping out as well. These junior coaches are experienced and were hand-picked by adult staff to help with the teams. They are trained and safe.",
          ],
        ]),
      },
    ]),
    section("levels", "Teams and Levels", [
      details(
        "Novice",
        ["Best for", "Beginners or athletes who are new to competitive cheer."],
        ["Commitment", "Low to moderate commitment with 1-2 practices per week for 1-1.5 hours."],
        ["Competition / focus", "Competitions are local and low pressure. Teams are scored but not ranked by the judging panel."],
        ["Financial commitment", "Less financial commitment."],
        ["Level goal", "Introduce athletes to competitive cheer while having fun!"]
      ),
      details(
        "Prep",
        ["Best for", "Athletes with some cheer experience or those who want to advance their skills without the pressure of elite competitions."],
        ["Commitment", "Moderate commitment with 1-2 practices a week for 2 hours."],
        ["Competition / focus", "Teams focus on skill progression and routine execution while focusing on quality of cheer routines. Most competitions are local but can be regional or national; teams are scored and ranked by a judges panel at competitions."],
        ["Financial commitment", "Moderate costs, with less costly uniforms and choreography (if any choreography fee applies)."]
      ),
      details(
        "Elite",
        ["Best for", "Experienced athletes who are ready to be committed to high-level competitive cheerleading."],
        ["Commitment", "Higher commitment with 2-3 practices a week for 2 hours each, as well as conditioning and choreography sessions."],
        ["Competition / focus", "Focuses on advanced skills, precision of routine, and a high level of excellence in execution. Competitions are regional and potentially national."],
        ["Financial commitment", "High financial commitment with premium uniform and professional choreography."],
        ["Level goal", "Instilling discipline and dedication in order to achieve the highest level of success at competitions."]
      ),
    ]),
    section("placement", "Athlete Placement", [
      bullets(
        "We are very focused on helping each individual excel to the best of their ability and helping them realize their full potential. We firmly believe that our success originates from the dedication and commitment of our athletes and parents.",
        "We encourage positive attitudes and respectful behavior within the LCC program. We carefully consider each athlete and their team placement. Ultimately, our goal is to place your athlete where they will grow with self-confidence and be the best that they can be! A team cannot be successful without individual greatness.",
        "There may be athletes on any team who tumble at different levels; this is standard as a small gym. Athletes will also be placed based on their abilities to stunt, jump, and dance."
      ),
      heading("Age Groups"),
      bullets(
        "Some ages differ for Elite/Prep.",
        "Novice-Tiny: 2018-2022",
        "Tiny: 2018-2020",
        "Mini: 2016 and later",
        "Youth: 2012 and later",
        "Junior: 2009 and later",
        "Senior: 2006-2015"
      ),
      heading("Tumbling Skills by Level: Prep and Elite"),
      groups(
        "grid",
        ["Level 1", ["Forward roll or handstand roll", "Cartwheels, round-offs, backbends", "Back walkovers, front walkovers"]],
        ["Level 2", ["Standing back handspring", "Round-off back handspring; front handspring", "Front walkover series"]],
        ["Level 3", ["Standing back handspring series", "Round-off back handspring tuck and round-off tuck", "Aerial, punch front"]],
        ["Level 4", ["Standing tuck and back handspring tuck", "Round-off back handspring layout plus forward skill connection"]],
        ["Level 5", ["Jump tuck; 2 to a layout", "Round-off back handspring full; any forward series connection"]]
      ),
    ]),
    section("attendance", "Attendance Policy / Conduct", [
      bullets(
        "Athletes are allowed to participate in school sports, but practices missed should be as limited as possible.",
        "Athletes are allowed 4 excused practices per season and 2 unexcused practices. Practices are excused for reasons such as major illness or injury, family death, family wedding, or a game for a school sport. Travel sports are not excused. Work is also unexcused.",
        "All absences must be submitted on the Google Doc form.",
        "Gymnastics is also mandatory for cheerleaders, and the same attendance policy applies.",
        "Students/Athletes are not allowed, under any circumstance, to participate in activities such as smoking, vaping, the use of illegal substances, drugs, pills not prescribed to them by a physician, or drinking. These acts will result in punishments such as sitting out of competitions or possible elimination from the program.",
        "Late Pick Up Fee - We understand things happen. Always feel free to message your coach when you’re going to be late to pick up your child. We will start charging a $5 fee if you’re later than 15 minutes to pick up your child. We have other teams and classes to get to, and we cannot legally leave your child unsupervised while we coach.",
        "Practice Wear - Your team will have a designated color to wear to practice. Athletes are expected to wear black shorts and the color shirt they are assigned, along with their black cheer shoes.",
        "Injury Policy - If your child is injured, they will have to supply a doctor’s note and a release note to the coaches. While they are injured, they are still expected to be at practice with their team to show engagement and so they know all changes and can jump right back in upon their return. Absences can be discussed with the coaches and may be excused at the coaches’ discretion; otherwise, the absence will count as unexcused."
      ),
    ]),
    section("cost", "Cost", [
      paragraph(
        "Transparency of costs and payments is a high priority of this gym. You, as a payer, have the right to know what you are paying for and when you are paying for it. PLEASE ask Kelsey ANY questions about costs. IT IS HIGHLY ENCOURAGED!"
      ),
      callout(
        "pink",
        "Midseason Withdrawal / Quitting Fee",
        "There is a $350 quitting fee if you/your child decides to quit midseason. This fee will go toward reworking the routine. If the uniform has not been paid for by the parent, the uniform must also be returned to the gym. This applies to every athlete on a Prep team or higher."
      ),
      heading("Elite Teams", true),
      paragraph(
        "Estimated season total: around $3,000. This estimate includes a combination of standalone season costs and payments made to the gym.",
        true
      ),
      costs(
        ["Choreography", "Estimated $340 / athlete", "Due June 1. Amount is estimated until final teams are created."],
        ["Clean-up fee", "$90", "Due September 1."],
        ["Uniform", "About $300 / athlete", "Can be fundraised. If your child has a uniform from last season, this cost does not apply."],
        ["Shoes", "Around $60", "Brand may vary. Shoes must be black cheer shoes; black tennis shoes do not qualify."],
        ["Bows", "$36"],
        ["Monthly tuition", "$110", "Due on the 1st of every month."],
        ["Competition fees", "$110", "Due on the 15th of every month; can be fundraised."],
        ["Music for routines", "$50"],
        ["Coaches fees", "$75"],
        ["Banquet fee", "$5"]
      ),
      heading("Elite Costs Not Included"),
      bullets(
        "Travel expenses such as gas, food, and housing for competitions.",
        "Family fees for competitions (entry fees).",
        "If Elite teams attend an end-of-season event such as Small Gym Show Down in Alabama or Florida Finals, this is an ADDITIONAL COST and is not included in any of the prices above."
      ),
      heading("Prep Teams", true),
      paragraph(
        "Estimated season total: around $2,550. This estimate includes a combination of standalone costs and costs paid to the gym. Recurring payments are $90 on the 1st and $90 on the 15th of each month; the payment on the 15th can be fundraised.",
        true
      ),
      costs(
        ["Choreography", "Estimated $340 / athlete", "Includes the initial summer choreography. Due June 1. Amount is estimated until final teams are created."],
        ["Clean-up fee", "Estimated $90 / athlete", "Due September 1."],
        ["Monthly tuition", "$90", "Due on the 1st of every month."],
        ["Competition fees", "$90", "Due on the 15th of every month; can be fundraised."],
        ["Uniform", "Around $300", "Same as Elite."],
        ["Bows", "$36"],
        ["Shoes", "Around $50", "Depending on brand."],
        ["Music", "$40", "Due June 1."],
        ["Coaches fee", "$50"],
        ["Banquet fee", "$5"]
      ),
      heading("Novice Teams", true),
      paragraph(
        "Estimated season total: around $1,600. This estimate includes a combination of standalone costs and costs paid to the gym. Recurring payments are $65 on the 1st and $65 on the 15th of each month; the payment on the 15th can be fundraised.",
        true
      ),
      costs(
        ["Monthly tuition", "$65", "Due on the 1st of every month."],
        ["Competition fees", "$65", "Due on the 15th of every month; can be fundraised."],
        ["Uniform", "$125"],
        ["Bows", "$36"],
        ["Shoes", "$40"],
        ["Music", "$40"],
        ["Choreography", "$50"],
        ["Coaches fee", "$50"],
        ["Banquet fee", "$5"]
      ),
    ]),
    section("schedule", "Schedule", [
      heading("Practices"),
      bullets("Practices will begin July 6th."),
      callout(
        "green",
        "Mandatory Summer Choreography",
        "Summer choreography is around June 13-21 and is mandatory for all teams unless prior arrangements are made."
      ),
      bullets(
        "Elite teams will practice two times a week on Mondays and Thursdays for two hours each day through the month of July, then will switch to Sundays and Mondays beginning August 9th.",
        "A third practice might be added the week before competitions if the coaches deem it necessary.",
        "Prep teams will practice every Monday and every other Thursday for 1.5 hours each day through the month of July, then will switch to every Monday and every other Sunday beginning August 9th.",
        "An additional practice may be added the week before a competition if coaches deem it necessary.",
        "Novice teams will practice once a week on Mondays for 1 hour.",
        "A second practice may be added the week before a competition if coaches deem it necessary."
      ),
      heading("Competitions"),
      callout(
        "pink",
        "Dates Subject to Change",
        "Competition dates are subject to change due to cost or event cancellation."
      ),
      groups(
        "table",
        [
          "Elite",
          [
            "11/22 - Apex, Owensboro",
            "12/5 - Global, Owensboro",
            "1/9-1/10 - MCDA, French Lick",
            "1/23-1/24 - Royal, Owensboro",
            "2/6 - All Out, Indy",
            "2/20-2/21 - Deep South, Cincinnati",
            "Tentative: 3/13-3/14 - Wave/GMCE, French Lick",
            "End of season",
          ],
        ],
        [
          "Prep",
          [
            "12/5 - Global, Owensboro",
            "1/9-1/10 - MCDA, French Lick",
            "1/23-1/24 - Royal, Owensboro",
            "2/6 - All Out, Indy",
            "3/13-3/14 - Wave/GMCE, French Lick",
          ],
        ],
        [
          "Novice",
          [
            "12/5 - Global, Owensboro",
            "1/9-1/10 - MCDA, French Lick",
            "1/23-1/24 - Royal, Owensboro",
          ],
        ]
      ),
    ]),
    section("tryouts", "Tryout Information", [
      paragraph(
        "Tryouts are actually just an evaluation of the child’s skills so the coaches know where to place them. Every child will make a team, no matter their skill level!"
      ),
      paragraph(
        "All students should wear a plain black shirt and plain black shorts with their cheer shoes if they have them."
      ),
      {
        type: "table",
        columns: ["Group", "Age", "Warm Up", "Tryouts"],
        rows: [
          ["Tiny/Novice Age Groups", "5-7 yrs old", "12:00 PM - Warm up", "12:30 PM - Tryouts begin"],
          ["Mini-Youth", "8-11 yrs old", "2:30 PM - Warm up", "3:00 PM - Tryouts begin"],
          ["Junior-Senior", "12+ yrs old", "4:00 PM - Warm up", "4:30 PM - Tryouts begin"],
        ],
        centered: true,
      },
    ]),
  ],
  acknowledgement:
    "I have read the contract above and understand my responsibilities as an athlete/parent. I will comply with this contract to the best of my ability. I understand that the prices listed, as well as dates of practices and competitions, are subject to change within reason.",
}
