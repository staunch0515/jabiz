// The partner site's English text, with the same structure as zh.mjs (boards B1–B10). `{brand}` is replaced by index.mjs
// with the brand profile's name in this language (Q61).

const CAT = ['Great products that need explaining', 'Waiting time', 'After the purchase', 'Experience trees and paths', 'Verification and certificates', 'Team training and checks', 'Certificates for hiring', 'Surveys', 'Let people who know bring friends', 'Local and events']

export default {
  skip: 'Skip to content',
  moved: 'This page has moved to a new address',
  navLabel: 'Main sections',
  terms: '',
  menu: 'Open menu',
  nav: { home: 'Home', takers: 'Learners', sponsors: 'Sponsors', practices: 'Best practices', cases: 'Cases', maps: 'Skills & achievements', pricing: 'Pricing', partners: 'Partners' },
  signIn: {
    label: 'Sign in',
    taker: { name: 'Learner', text: 'Take quizzes, claim prizes, see your skills' },
    sponsor: { name: 'Sponsor', text: 'Make quizzes, publish, see the numbers' },
  },
  footer: {
    compare: "Compare ad formats",
    tagline: 'Turn ads into knowledge worth learning, in English, Japanese and Chinese.',
    product: 'Product', surveys: 'Surveys', together: 'Partners', operators: 'Operators', contact: 'Contact us',
    legal: 'Legal', language: 'Language',
  },
  legalNames: {
    terms: 'Learner Terms', 'sponsor-terms': 'Sponsor Terms', privacy: 'Privacy Policy', commerce: 'Specified Commercial Transactions Act notice',
    'contest-rules': 'Official Rules', ai: 'About AI',
  },
  band: {
    title: 'Start with one quiz',
    text: 'Start on your phone with "How to become a Sponsor"; pass it to become a Sponsor, then make your first quiz on a computer. No monthly fee.',
    become: 'Become a Sponsor', contact: 'Contact us',
  },
  gift: {
    title: 'Granted Kudos',
    rows: [['Become a Sponsor', '1,000 Kudos granted'], ['After business verification', 'Another 5,000 Kudos granted'], ['Total', '6,000 Kudos']],
    note: 'Granted Kudos pay platform fees and are valid for 90 days; they are used first when you pay platform fees.',
  },

  meta: {
    compare: { title: "Compare ad formats · {brand}", description: "Most ads cost the same whether or not anyone understood; {brand} rewards only people verified to understand you. A point-by-point comparison with cost estimates" },
    home: { title: '{brand} · Ads are knowledge too', description: 'Turn your products and stories into quizzes, and reward only the people who understood and answered correctly. Free for Learners, right in the browser.' },
    takers: { title: 'Learners · {brand}', description: 'Watch a short video, answer a few questions, get a reward. No app to install, works in the browser; taking quizzes is free.' },
    sponsors: { title: 'Sponsors · {brand}', description: 'A quiz is an ad that people actually watch to the end. A video and a few questions; reward, audience and fees all on one publication form.' },
    practices: { title: 'Best practices · {brand}', description: '21 practices in five groups, from who it reaches to what happens after they answer.' },
    cases: { title: 'Cases · {brand}', description: 'One approach, dozens of uses: 56 uses in 10 groups, each one ready to use today.' },
    maps: { title: 'Skills & achievements · {brand}', description: 'Like a tech tree in a game, the next step is always visible: skill point conditions, knowledge trees and level trees, achievements anyone can verify online.' },
    pricing: { title: 'Pricing · {brand}', description: 'Free for Learners. Sponsors pay no monthly fee, only for what they use. The platform takes no cut of rewards.' },
    partners: { title: 'Partners · {brand}', description: 'Operators serve the Sponsors of a region: onboarding them, reviewing publications and publishing prices.' },
    contact: { title: 'Contact us · {brand}', description: 'About partnering, or something not working well? Write to us.' },
  },

  mock: {
    aiCard: { title: 'AI questions · from your video and notes', question: 'Where do ancient tea trees usually grow?', options: ['In mountain forests above 1,200 m', 'In large tea gardens on the plains', 'In rooftop gardens in cities'], adopt: 'Use it', another: 'Try another' },
    challenge: 'Challenge',
    labels: {
      hero: 'The Learner app', quiz: 'Learner app: answering', shorts: 'Learner app: video feed', result: 'Learner app: passed',
      feed: 'Learner app: home', tree: 'Learner app: skills', editor: 'The Sponsor app: quiz', today: 'The Sponsor app: today',
      publish: 'The Sponsor app: publication form', stats: 'The Sponsor app: statistics', scan: 'Learner app: scanning an Operator\'s code',
      official: 'Learner app: How to become a Sponsor', signup: 'The Sponsor app: sign up', review: 'The Sponsor app: details and verification', ops: 'Operator Management System',
    },
    addrSponsor: (b) => `${b} · Sponsor`,
    addrOps: (b) => `${b} · Operator`,
    shorts: {
      caption: 'Ancient tea trees mostly grow in mountain forests above 1,200 m', av: 'Y', sponsor: 'Yunling Tea House', left: ' · 6 hours left',
      title: 'The mountain behind a leaf', reward: 'Tasting pack · worth 100 Kudos', lit: 'Lights up 3 skill points · achievement "Ancient Tea Seeker"',
    },
    quiz: {
      progress: 'Question 2 of 3', question: 'What do shade trees do for ancient tea trees',
      options: ['Block strong sun and keep the forest humid', 'Make the tea trees grow taller', 'Attract more tourists', 'Nothing'], next: 'Next question',
    },
    result: {
      pass: 'Passed', line: 'All 3 correct · finished Dec 2, 14:05', got: 'You got',
      rows: [['Tasting pack · worth 100 Kudos', 'In-store pickup · by Dec 31'], ['3 skill points lit', 'Mountains and regions, ancient tea trees, shade trees'], ['Achievement "Ancient Tea Seeker"', 'Awarded by Yunling Tea House']],
      claim: 'Claim prize',
    },
    feed: [
      { av: 'Y', avBg: '#2f4f43', name: 'Yunling Tea House', tag: ' · 6 hours left', title: 'The mountain behind a leaf', text: 'Xishuangbanna\'s climate, ancient-tree and terrace tea, shade trees and biodiversity.', cover: 'linear-gradient(160deg, #a9c3a4, #2d4a37)', dur: '1:35', reward: 'Tasting pack · worth 100 Kudos', passed: '41 passed', mins: '5 min', lit: 'Lights up 3 skill points · achievement "Ancient Tea Seeker"' },
      { av: 'H', avBg: '#6b4f2f', name: 'Honmachi Books', tag: '', title: 'How a book gets printed', text: 'From typesetting and platemaking to binding; afterwards you can read the secrets on a spine.', cover: 'linear-gradient(160deg, #d9c7a5, #6b4f2f)', dur: '2:10', reward: 'Up to 300 Kudos', passed: '128 passed', mins: '6 min', lit: 'Lights up 1 skill point' },
    ],
    stat: { title: 'The mountain behind a leaf · this week', passed: 'Passed', line: '53 started · 41 passed' },
    tree: {
      title: 'Skills', tabs: ['Tea Mountains 18/32', 'Tea Drinker Levels 2/3'], before: 'Requires', after: 'Leads to',
      nodes: ['Picking seasons', 'Ancient tea trees', 'Soil', 'Mountains and regions', 'Vintages of ancient-tree tea'], atLeast: 'At least 2',
      legend: ['Lit', 'Open to challenge', 'Locked'], where: 'Tea garden · level 5 · open to challenge', cond: 'Light up at least 2 (you have 3)', start: 'Start the challenge',
    },
    sp: {
      word: 'Sponsor', areas: ['Today', 'Quizzes', 'Publications', 'Learners', 'Skills', 'Funds'],
      today: {
        title: 'Today', todo: 'For you to handle 3',
        rows: [['2 in-store pickups', 'The mountain behind a leaf', 'Go to the counter'], ['1 conversation', 'A Learner asks about the tasting pack\'s flavor', 'Reply'], ['Publication approved', 'A tea\'s journey · issue 3', 'View']],
        running: 'Running publications', passedWord: 'passed',
        pubs: [['The mountain behind a leaf', '6 hours left · tasting pack', 41, 78], ['Tea Drinker Levels · exclusive', '12 days left · worth 300 Kudos', 9, 30]],
      },
      editor: {
        video: 'Video', questions: ['Where ancient-tree tea grows', 'What shade trees do', 'What terrace tea is like'], ai: 'AI questions',
        languages: ['English · main', '日本語', '中文'], question: 'Where do ancient tea trees usually grow?',
        options: ['In high mountain forests with shade trees', 'In neatly pruned rows on the plains', 'In greenhouses'], correct: 'Correct',
        explanation: 'Explanation: ancient tea trees mostly grow in Yunnan\'s mountain forests above 1,200 m, mixed with shade trees.', preview: 'What Learners see',
        short: ['In high mountain forests…', 'In neatly pruned rows…', 'In greenhouses'],
      },
      publish: {
        title: 'Publication form',
        rows: [['Name and cover', 'The mountain behind a leaf'], ['Quiz', 'Version 3 · 3 questions'], ['Time', 'From Dec 2 · 7 days'], ['Reward', 'In-store pickup · tasting pack · worth 100 Kudos'], ['Passing earns', '3 skill points lit · achievement "Ancient Tea Seeker"'], ['Who can see and answer', 'Tea Drinker Level ≥ intermediate · tea 3+ times a week'], ['Sharing and promotion', 'Link · QR poster · invitation list'], ['Fees', 'Up to ¥4,820']],
        submit: 'Submit for review',
      },
      stats: {
        sub: 'Statistics · counts only', kpis: [['Started', '53'], ['Passed', '41'], ['Pass rate', '78%']],
        byDay: 'By day · started', days: ['11/26', '27', '28', '29', '30', '12/1', '12/2'], byQuestion: 'By question · share correct',
        questions: [['Where ancient-tree tea grows', 92], ['What shade trees do', 81], ['What terrace tea is like', 64]],
      },
    },
    become: {
      scan: { title: 'Scan the code your Operator gave you', serves: 'This Operator will serve you', operator: 'Xishuangbanna Operations', open: 'Open "How to become a Sponsor"' },
      official: { caption: 'Sponsors explain their products in one video', av: 'Q', sponsor: '{brand} Official', left: '', title: 'How to become a Sponsor', reward: '1,000 Kudos granted when you pass', lit: '' },
      signup: { title: 'Create a Sponsor account', email: 'Email', done: 'Passed "How to become a Sponsor" · your Operator: Xishuangbanna Operations', next: 'Continue' },
      review: { title: 'Details and verification', rows: [['Company details', 'Filled in', true], ['Verification', 'Done', true], ['Operator review', 'In review', false]] },
    },
    ops: {
      title: 'Operator Management System', kpis: [['My Sponsors', '24'], ['Publications to review', '3'], ['Distributed this month', '1,862']],
      rows: [['Yunling Tea House · The mountain behind a leaf', 'To review'], ['Honmachi Books · How a book gets printed', 'To review'], ['Price list · from January 2027', 'Published']],
    },
    verify: { label: 'Certificate verification page', title: 'Ancient Tea Seeker', who: 'Lin Xiaoyu · December 2, 2026', from: 'Awarded by Yunling Tea House · lit "Mountains and regions" in "Tea Mountains"', ok: 'Verified · {brand}' },
    trees: {
      label: 'Knowledge tree "Tea Mountains" and level tree "Tea Drinker Levels", linked by the achievement "Ancient Tea Seeker"', knowledge: 'Knowledge tree · Tea Mountains', level: 'Level tree · Tea Drinker Levels',
      nodes: ['Picking seasons', 'Ancient tea trees', 'Soil', 'Shade trees', 'Mountains and regions', 'Terrace tea', 'Vintages of ancient-tree tea', 'Brewing and tasting'], canSub: 'Open to challenge',
      achievement: 'Ancient Tea Seeker', achievementSub: 'Achievement · usable as a condition', levels: ['Beginner', 'Intermediate', 'Advanced'], levelSub: 'Exclusive quizzes',
      badges: ['At least 2', 'All', 'Any', 'Must be lit before answering'], legend: ['Lit', 'Open to challenge', 'Locked', 'Achievement', 'Condition', 'Condition on a link'],
    },
  },

  home: {
    practices: 'Best practices',
    title: ['Ads are ', 'knowledge too'],
    points: [['Rewards go only to people who understand you', ': they watch the video and answer correctly to earn it. You never pay for scrolled-past impressions.'], ['Every reward lands with someone who understood', ': everyone who receives one has answered correctly and understood what you wanted them to know.']],
    become: 'Become a Sponsor', learn: 'Sign up as a Learner', cases: 'See cases',
    intro: {
      title: '{brand} in 1 minute', coverTitle: '{brand}\nin 1 minute', captions: 'English subtitles', play: 'Play "{brand} in 1 minute"',
      cards: [
        ['play', 'What Learners can do', 'Watch a short video and take the challenge; pass to get a reward, light up skills and earn achievements, and anyone can verify your certificates online. No app to install, and taking quizzes is free.'],
        ['ai', 'What Sponsors can do', 'Turn products and stories into quizzes, use rewards to find people who really understand you, and see counts and statistics. No monthly fee.'],
      ],
      note: 'In Chinese, Japanese and English, all with subtitles',
      more: 'About Sponsors',
    },
    compare: {
      more: "Compare ad formats",
      title: 'The same ad budget, spent on people who understand',
      text: 'Traditional ads charge by impressions, and most of the budget goes on a few seconds of scrolling past. Here, your rewards go only to people who watched and answered correctly.',
      corner: 'Compared', cols: ['Traditional ads', '{brand}'],
      rows: [
        ['What you get', 'Impressions (per view) and clicks', 'People who understood and answered correctly (rewards per pass)'],
        ['What viewers get', 'Interrupted', 'Kudos, prizes, lit skills and achievements'],
        ['After the purchase', 'The same ad keeps following them', 'Quizzes already answered stop appearing; advanced and after-sales content comes next'],
        ['What data you see', 'Seconds of attention', 'How many understood and which question was missed most (counts only, never who answered what)'],
      ],
    },
    how: {
      title: 'How it works',
      steps: [
        ['Make a quiz', 'Upload or pick a video and write a few questions; AI helps you write them and translate into English, Japanese and Chinese.'],
        ['Learners learn and answer', 'Learners watch the video on their phones and take the challenge; only correct answers pass.'],
        ['In-store or digital prizes', 'Passing earns your reward: in-store pickup, cash, a digital prize or platform Kudos. You see how many people understood you; reward records show only each winner\'s display name.'],
      ],
    },
    use: {
      title: 'Where to use it',
      text: 'Great products that need explaining, the minutes waiting for food, next steps after a purchase, staff training, surveys… one approach, dozens of uses.',
      groups: ['hard', 'waiting', 'after', 'paths', 'certs', 'teams', 'surveys', 'referrals'],
      list: (titles) => `${titles.join(', ')}…`,
      count: (n) => `${n} ${n === 1 ? 'use' : 'uses'}`, all: (n) => `See all ${n} cases`,
    },
    match: {
      title: 'Rewards go only to the people you want', text: 'Never pay for exposure you don\'t want.',
      cards: [
        ['users', 'Custom items', 'You write the questions (like "How often do you drink tea each week"); Learners answer once, used only for matching.'],
        ['globe', 'Region, language, level, invitation list', 'Show a publication only to people nearby, people who speak a language, or your advanced Learners.'],
        ['chart', 'Counts only, never who answered what', 'You see how answers are distributed (fewer than 5 people are not shown), never who answered what. Reward records show only the winner\'s display name, never their email.'],
      ],
    },
    gift: { title: 'Try it with Kudos on us', text: 'Pass "How to become a Sponsor" to become a Sponsor and get 1,000 Kudos; complete business verification for another 5,000, 6,000 Kudos in total. Granted Kudos pay platform fees, and there is no monthly fee.' },
    takers: { more: 'About Learners' },
  },

  sponsors: {
    compare: { title: "Compared with other ad formats", text: "TV, flyers, search, short video: you pay whether or not anyone understood. Compared point by point with {brand}, with cost estimates" },
    title: ['A quiz is\nan ad that\n', 'people actually watch'],
    lead: 'Start with a video and a few questions. Reward, who can see, who can answer and fees all sit on one publication form.',
    become: 'Become a Sponsor', fees: 'See pricing',
    editor: {
      title: 'A video and a few questions, written once in three languages',
      text: 'Upload your own video or use one another Sponsor has shared. You decide the questions and explanations, or let AI draft them first.',
      points: [['Video', 'Upload your own, or use shared videos (exposure fee).'], ['AI questions and translation', 'Questions from your video and materials; one click to translate into Japanese and Chinese, which you check line by line.'], ['Three-language preview', 'On the right is exactly what Learners see.']],
    },
    publish: {
      title: 'One publication form, filled in top to bottom',
      text: 'Time, reward, what passing earns, who can see and answer, how to share; fees are calculated as you go, and your Operator reviews it after you submit.',
      points: [['Reward', 'Pick one of four: platform Kudos, cash, in-store pickup or a digital prize.'], ['Passing earns', 'The reward, lit skill points and achievements, all in one place.'], ['Sharing and promotion', 'Link, QR poster, invitation list (up to 2,000 invitations a day).']],
    },
    more3: [
      ['Skill maps and achievements', 'Knowledge trees show what people learn, level trees show which level they are at; achievements link the two.', 'About skills and achievements'],
      ['Learners and prizes', 'Prizes are claimed in-store, in cash or digitally; staff confirm in the app, with a 6-digit pass as backup. Conversations, notifications and announcements are here too.'],
      ['Data', 'Statistics by day, by question and by skill point, exported as CSV or XLSX. Counts only, never who answered what.'],
    ],
    also: {
      title: 'You can also',
      cards: [
        ['hands', 'Partner benefits and shared videos', 'Offer benefits to and from other Sponsors; pay an exposure fee to use their videos, and your videos reach more people when others use them.'],
        ['home', 'Public page', 'Your own mini site: Learners see all your live quizzes and achievements here.'],
      ],
    },
    surveys: {
      title: 'Surveys',
      text: 'Surveys people actually finish, answered by the people you want to ask. Every complete response is rewarded, so response rates are high and answers are thoughtful. The old /surveys/ now leads here.',
      cards: [
        ['doc', 'Question types', 'Single or multiple choice for each question, as many questions as you like. No right or wrong: surveys ask, they don\'t score.'],
        ['check', 'Honest, complete answers', 'One response per person, submitted only when every question is answered, never partly; add a time limit when needed.'],
        ['gift', 'Rewards for finishing', 'Every complete response earns your prize or a digital prize.'],
      ],
      two: [
        ['users', 'Reach the right respondents', 'Publish to everyone nearby, to a chosen region, or only to your invitation list; invitees get a one-tap link and no one else can answer.',
          [['Invitation only', 'Open only to your invitation list'], ['Region targeting', 'Public surveys only in chosen regions'], ['Maximum responses'], ['Scheduled start and end']]],
        ['chart', 'Results right away', 'The Sponsor app shows completions and prizes by day.',
          [['Daily statistics', 'Completions and prizes'], ['Export', 'CSV and XLSX'], ['Never who answered what', 'No one\'s answers are ever shown or exported']]],
      ],
    },
    become2: {
      title: 'Become a Sponsor',
      text: 'Five steps, from scanning an Operator\'s code to publishing your first quiz. The first two are on your phone, the last three on a computer.',
      steps: [
        ['Scan an Operator\'s code', 'Your Operator gives you a QR code or link. Whoever\'s code you scan serves you; you can\'t choose, and it never changes.'],
        ['Watch the official video and pass', 'Take "How to become a Sponsor" on your phone. Pass to become a Sponsor and get 1,000 Kudos; if you don\'t pass, try again.', '1,000 Kudos granted'],
        ['Create a Sponsor account', 'Open the Sponsor app on a computer and sign up; your pass and your Operator are saved on the server, so nothing is lost when you switch devices.'],
        ['Submit details for Operator review', 'Fill in your company details and complete business verification, then your Operator reviews them; another 5,000 Kudos once verified.', 'Another 5,000 Kudos granted'],
        ['Write questions and publish', 'Make your first quiz, fill in the publication form, and it goes live after review.'],
      ],
      end: 'Open the Sponsor app. If you haven\'t taken "How to become a Sponsor" yet, ask your Operator for a code or link first.',
    },
  },

  // B2p 最佳实践 (/practices/, 12-22, boards Practices / PracticesPhone / PracticesText): its own page since the 17th
  // version (was the sponsors page's #practices); five groups, items numbered 01–21 in order. The lead is also the
  // sponsors page's row under it and the page's meta description.
  practices: {
    title: 'Best practices',
    lead: '21 practices in five groups, from who it reaches to what happens after they answer.',
    groups: [
      { title: 'Who it goes to', items: [
        ['Region: send it where your shop is',
          'Regions are broad, such as "Japan" or "Global". With a region alone, a Tokyo tea house reaches all of Japan, and someone in Hokkaido who passes still cannot come to the shop. If you serve one area, always add a City condition so it only reaches your city. Choose a region alone only if people can buy from you nationwide or online. Regions cost nothing; the cost of a wrong choice is rewards going to people who will never come.'],
        ['More conditions: better aimed, fewer people',
          'You can filter by a Learner\'s profile, such as gender and age or occupation and interests, and by their history on {brand}: how long they have been here, how many times they have passed, which achievements they hold. Several choices in one condition mean "any of"; separate conditions must all be met, and each one you add cuts the number. Before publishing, use "Count matching Learners"; counting is free. Aim for several times more people than the rewards you plan to give, or the time runs out with rewards left over.'],
        ['Custom items: ask the one question that finds buyers',
          'A tea seller asks "How many times a week do you drink tea?"; a running-shoe brand asks "How many times a month do you run?". Learners who have not answered the question cannot see your publication, so numbers drop noticeably at first: leave time for people to answer. Each item is charged by the day, so one sharp question costs less than three vague ones and aims better.'],
        ['People you already know: invite them',
          'For members, regulars or people who signed up for an event, use "Only people I invite". Each person gets an email with their own link, and the publication is not listed on the home page. Every reward goes to someone already interested in you.'],
        ['People on site: use a QR code',
          'Put up the QR code of a publication set to "Only by QR code or link" in your shop or at your event. It is not listed on the home page; only people who scan the code can answer. The minutes spent in line or waiting for food become the time they get to understand you, and they collect on the spot.'],
      ] },
      { title: 'What to ask', items: [
        ['Ask why they should choose you, not trivia about you',
          'Knowing the year you were founded makes no one want to buy. Ask how you differ from others, who you suit and how to use what you sell. Every right answer is one more reason to choose you.'],
        ['The explanation is your best pitch',
          'People who answer wrong read the explanation word by word; it is when they pay the most attention. Explain the point in a sentence or two, then say how your product handles it. That sticks better than saying it again in the video.'],
        ['One attempt each, and every answer in your content',
          'Each person can answer a publication once, with no retry. Ask about something the video or article never covered and even people who watched carefully get it wrong. They feel tricked, which hurts your brand.'],
        ['Set the pass mark at "watched it properly"',
          'Set it too low and people who never watched guess their way through, so the reward is wasted. Too high and careful viewers fail and feel played. For six questions, four or five right is about right: guessing will not get there, attention will. Give a generous time limit; the aim is understanding, not speed.'],
        ['To welcome visitors from abroad, offer their language',
          'The home page lists only quizzes offered in the Learner\'s own app language. Offer only Chinese and Learners who use Japanese or English never see you. If visitors from abroad often come to your shop, offer all three.'],
      ] },
      { title: 'What to give, and how much', items: [
        ['Make your own product the prize',
          'A sample or a first try is closer to a purchase than cash: only people who have used it once really know whether to buy it next time. Choose in-store pickup, and the moment they collect it they are standing in front of you, with your full-price range within reach.'],
        ['Match the reward to the time it takes',
          'A quiz takes a few minutes. Too small a reward and no one gives those minutes; too big and you draw people who only want the reward and care nothing for you. A cup of tea or a small trial size is about right.'],
        ['Use reward tiers to reward real understanding',
          'Rewards can be tiered by score: more for a perfect score, less for a bare pass. The most careful people get the most, and the number in each tier shows you how well people understood.'],
        ['Think hard about the top tier: it sets the delivery fee per person',
          'The delivery fee is charged per person who starts answering, whether or not they finish or pass. The price per person follows the value of your highest reward tier, within a floor and a ceiling. Set the top tier very high and every person who starts costs more. Give several medium rewards rather than one very large one.'],
        ['Cap the total with winners and a budget',
          '"Maximum winners" is the number of rewards you plan to give, and the delivery fee prepaid at submission is worked out from it. Set a Budget as well and rewards stop when it is reached, so you never overspend. For your first publication, start small: see how it goes, then give more next time.'],
        ['Use your own video and pay no exposure fee',
          'A video shared by another Sponsor carries an exposure fee per exposure. Film a short video of your own: it costs less, and it says exactly what you want people to understand.'],
      ] },
      { title: 'When to publish', items: [
        ['The shorter the window, the faster people act',
          'A publication can run for up to a year, but "Ends at 8 tonight, only 50" gets a faster response than "No end date". Custom items are charged by the day, so the longer it runs, the more it costs. For a product launch or your anniversary, run a short one each time.'],
        ['Set the deadline for when people can come',
          'For in-store pickup, end within opening hours and leave time for people to get there. Ending on a Sunday afternoon works better than a Friday night.'],
      ] },
      { title: 'After they answer', items: [
        ['Show the product while interest is high',
          'People understand most and care most the moment they finish. Add the products the quiz talks about under the quiz\'s Products, so Learners see them as soon as they finish and never have to look for them.'],
        ['Lead people deeper, level by level',
          'Use a level tree to go from how to choose, to how to use, to origin and craft. Passing unlocks skills and earns achievements automatically, and you can open each level only to people who unlocked the one before. Those who reach the top are the people you most want to keep, so give higher levels bigger rewards.'],
        ['Turn achievements into status',
          'People who earn an achievement like "Advanced Tea Drinker" like to show it. Use the With me achievement condition to give them quizzes and rewards of their own, and they keep coming back.'],
      ] },
    ],
    close: '{brand} does not promise that anyone will buy. It promises that everyone who receives your reward has truly understood you.',
  },

  maps: {
    title: ['Like a tech tree\nin a game,\n', 'the next step is always visible'],
    lead: 'On the skills page, Learners see the skill points they can challenge now in the middle: what they need first on the left, and where lighting one up leads on the right.',
    conditions: {
      title: 'Skill point conditions',
      cards: [
        ['tree', 'All', 'Everything on the left must be lit.'], ['any', 'Any', 'Lighting one of them is enough.'], ['atLeast', 'At least N', 'For example, "at least 2".'],
        ['lock', 'Must be lit before answering', 'Until it is lit, the linked quiz stays hidden (that\'s how exclusives work).'], ['auto', 'Lights up automatically', 'Skill points without questions light up once their conditions are met.'],
      ],
      note: 'Shown in the app\'s tech tree style (requirements on the left, what it leads to on the right), not as a layered dot diagram.',
    },
    trees: {
      title: 'Two kinds of tree, linked by achievements', swipe: 'Swipe sideways to see the whole map.',
      cards: [
        ['tree', 'Knowledge tree', 'What people learn. For example "Tea Mountains": mountains and regions, ancient tea trees, soil… lit one by one.'],
        ['medal', 'Achievement', 'Trees never refer to each other; only achievements serve as conditions.'],
        ['badge', 'Level tree', 'Which level someone is at. For example "Tea Drinker Levels": beginner, intermediate, advanced; it decides who can see and answer exclusive quizzes.'],
      ],
    },
    verify: {
      title: 'Every achievement can be verified online',
      points: [['From skill points', 'Light up a given skill point.'], ['From quiz records', 'Number of passes, average score or Kudos earned all work.'], ['Certificates', 'With the name, achievement and issuer; anyone can open the verification page, in Open Badges format.']],
    },
    ladder: {
      title: 'Every Learner starts from the same place',
      text: 'Take "How to become a Learner" first to become a full Learner; light up "How to refer a friend" before you can refer. After that, levels 2–5 light up automatically by the number of passes since becoming a Learner, with the achievements "First pass" and "Tireless learner". Gates apply only to features involving money or other people.',
      steps: [['Become a Learner', 'Take "How to become a Learner"'], ['Can refer', 'Take "How to refer a friend"'], ['Level 2', '3 passes'], ['Level 3', '10 passes'], ['Level 4', '30 passes'], ['Level 5', '100 passes']],
      gate: 'Gate',
    },
  },

  takers: {
    title: ['Watch a short video,\nanswer a few questions,\n', 'get a reward'],
    lead: 'No app to install. It works in the browser, and you can add it to your home screen. Taking quizzes is free.',
    start: 'Start the challenge',
    signIn: {
      title: 'How to sign up and sign in',
      text: 'Signing up and signing in are one step. The intro video comes in Chinese, Japanese and English, all with subtitles.',
      coverTitle: 'Sign up and sign in\nin one minute', pending: 'Video coming soon', play: 'Play "Sign up and sign in in one minute"',
      steps: [
        ['Continue with email', 'Enter your email and tap the link in the message; new users just add a name to finish signing up.'],
        ['Or use Google, Apple, Facebook or LINE', 'Your account is created automatically the first time.'],
        ['Already registered? You\'re signed in', 'After signing in, you can link other sign-in methods on your account page.'],
        ['Opening the link on another device', 'You\'ll be asked "Sign in on this device?"; just confirm.'],
        ['A password is optional', 'Once set, you can also sign in with it in the same place.'],
        ['Add it to your home screen', 'On iPhone, tap "Share" → "Add to Home Screen" in Safari; on Android, open Chrome\'s menu at the top right → "Add to Home screen". Then open it from the icon, just like an app.'],
        ['You stay signed in', 'No need to sign in every time on your phone.'],
      ],
    },
    how: {
      title: 'How to take a challenge',
      steps: [['Open', 'From a QR code, a link, the home feed or the video feed.'], ['Watch the video', 'The Sponsor tells you about their product and story.'], ['Challenge', 'Answer a few questions; if you understood, you\'ll get them right.'], ['Pass', 'Get a reward, light up skills and earn achievements.']],
    },
    claim: {
      title: 'How to claim the four kinds of reward',
      cards: [['Kudos', 'On the Kudos page, ready to transfer out.'], ['Cash', 'Collected in person, confirmed by both sides in the app.'], ['In-store pickup', 'Enter the code on site, or show your pass.'], ['Digital prize', 'Sent automatically when you pass; find it under Prizes.']],
    },
    first: {
      title: 'Start with "How to become a Learner"',
      text: 'This is the first skill point on the platform map. Once it\'s lit, you\'re a full Learner and can take every Sponsor\'s quizzes.',
      card: 'How to become a Learner', by: '{brand} Official · video guide', gets: 'Passing earns: "Become a Learner" lit',
    },
    data: {
      title: 'Your data belongs to you',
      cards: [['Sponsors see only counts', 'Not who you are or how you answered.'], ['We never sell your data', ''], ['Every kind of notification can be turned off', 'You can unsubscribe from emails.']],
    },
    band: { title: 'Watch a short video and start the challenge', text: 'Open it on your phone, or in a phone-sized window on a computer. Taking quizzes is free.' },
  },

  pricing: {
    title: ['Free for Learners\n', 'No monthly fee for Sponsors, pay only for what you use'],
    lead: 'There are three platform fees; unit prices follow the price list your Operator publishes.',
    fees: {
      title: 'Three platform fees', price: 'Unit price: see your Operator\'s price list',
      cards: [['users', 'Distribution fee', 'Per person who starts a quiz.'], ['globe', 'Audience rule fee', 'Per custom item, per day.'], ['play', 'Exposure fee', 'Paid to the platform when you use a video another Sponsor has shared.']],
    },
    flow: {
      title: 'You give the rewards, the platform takes no cut',
      points: [['Cash, in-store pickup, digital prizes', 'You hand them to Learners directly.'], ['Platform Kudos', 'Paid from your Kudos wallet; Learners can transfer them out.'], ['No cut of rewards', 'The platform charges only the three platform fees above.']],
      nodes: [['cash', 'Kudos wallet', 'Topped up by the Sponsor'], ['coin', 'Learner\'s Kudos', 'Arrives on passing'], ['share', 'Transfer out', 'By the Learner']],
    },
    more: [
      ['Granted Kudos', '1,000 Kudos when you become a Sponsor and another 5,000 after business verification, 6,000 in total; used first for platform fees.'],
      ['AI credits', 'AI questions, translation and covers are paid by usage; unit prices are on the price list.'],
      { title: 'Three principles', points: [['No monthly fee'], ['Pay nothing if you use nothing'], ['See the price before you submit', 'The publication form always shows the most you can spend.']] },
    ],
    faq: {
      title: 'Frequently asked questions',
      items: [
        ['Do Learners need to install an app?', 'No. It works in the browser, and they can add it to their home screen.'],
        ['Do Learners pay?', 'No. Taking quizzes, claiming prizes and lighting up skills are all free.'],
        ['Can I ask only people I invite?', 'Yes. People on your invitation list get a link, and no one else can answer.'],
        ['Who can see the answers?', 'You see the number of attempts, passes and how answers are distributed, never who answered what. Reward records show only each winner\'s display name.'],
        ['Why no cut of rewards?', 'Rewards are between you and Learners; the platform charges only for its own tools and services.'],
      ],
    },
  },

  partners: {
    title: ['In your region,\n', 'represent {brand}'],
    lead: 'Operators serve the Sponsors of a region: onboarding them, reviewing publications and publishing prices.',
    contact: 'Contact us',
    does: {
      title: 'What Operators do',
      steps: [
        ['Grow Sponsors', 'You have your own QR code; Sponsors who join through it are yours, permanently.'], ['Review publications', 'View, approve or return them in the Operator Management System.'],
        ['Publish prices', 'Set the unit prices of the three platform fees in your region.'], ['Handle questions', 'Questions from Sponsors and Learners come to you first.'],
      ],
    },
    gets: { title: 'What you get', text: 'Revenue share and terms are set by contract. Contact us and we\'ll explain how it works in your region.' },
    band: { title: 'Want to represent a region', text: 'Tell us your company and region, and we\'ll get in touch.' },
  },

  contact: {
    title: 'Talk to us', lead: 'About partnering, or something not working well? Write to us.', ways: 'Ways to reach us',
    email: { title: 'Email', text: 'For Sponsors, partners and media. We usually reply within a few business days.', write: 'Write an email' },
    become: { title: 'Become a Sponsor', text: 'Scan your Operator\'s code first; pass "How to become a Sponsor" to become a Sponsor and get 1,000 Kudos, then another 5,000 after business verification (6,000 in total). After you sign up, your Operator reviews your account.', more: 'How to become a Sponsor' },
    help: { title: 'Help for Learners', text: 'Questions about a quiz or a prize? The app\'s help page explains, and the Sponsors whose quizzes you took can see your prizes too.', open: 'Open the help page' },
    legal: { title: 'Company information and legal documents', text: 'Operator information and the notice required by Japanese law (Specified Commercial Transactions Act notice) are on the legal pages.' },
  },

  cases: {
    title: ['Cases\n', 'One approach, dozens of uses'],
    lead: (groups, total) => `Sponsors use a video and a few questions to explain what they want people to understand; Learners who understand and answer correctly get your reward. Below are ${total} uses in ${groups} groups, each one ready to use today.`,
    ask: { title: 'Not sure which one fits you?', text: 'Answer 5 questions from AI and get a plan. Free.', button: 'Ask AI' },
    jumpLabel: 'Case groups', learn: 'What people learn', get: 'Correct answers earn',
    band: { title: 'Your product has something worth learning too', text: 'Start on your phone with "How to become a Sponsor"; pass it to become a Sponsor, then make your first quiz on a computer.' },
    groups: [
      { id: 'hard', icon: 'spark', title: CAT[0], text: 'Products whose value needs explaining: explaining beats discounting', items: [
        ['Cameras and lenses', 'Sensors, focal lengths and choosing lenses', 'Digital prize · accessory coupon'],
        ['Custom keyboards and peripherals', 'Switch types, hot-swapping and PCBs', 'Digital prize · kit discount code'],
        ['Home appliances and smart home', 'What to look for and how to save energy', 'Platform Kudos'],
        ['Outdoor and sports gear', 'Fabrics, construction and correct use', 'Digital prize · coupon'],
        ['Direct-to-consumer brands', 'Brand story, craft and materials', 'Digital prize · first-order discount code'],
        ['B2B and SaaS tools', 'Core features and which teams they suit', 'Digital prize · extended trial'],
        ['Health and functional foods', 'What\'s in it and who it suits (general knowledge)', 'In-store pickup · trial size'],
        ['Skincare and makeup', 'Ingredients, skin types and how to use them', 'In-store pickup · samples'],
        ['Specialty coffee', 'Origins, processing and roast levels', 'In-store pickup · one pour-over'],
        ['Tea and farm produce', 'Origins, harvesting and brewing', 'In-store pickup · tasting pack'],
        ['Local crafts and handmade goods', 'How one thing gets made', 'In-store pickup · workshop discount'],
        ['Bookshops and publishing', 'How a book is made and how to read it', 'In-store pickup · bookmark and discount'],
        ['Education and training', 'How a course is structured and who it suits', 'In-store pickup · one trial class'],
      ] },
      { id: 'waiting', icon: 'clock', title: CAT[1], text: 'Waiting for food, servicing, your number or a queue: turn idle minutes into getting to know you', items: [
        ['Waiting for food at restaurants', 'Ingredients, technique and the story of signature dishes', 'In-store pickup · one drink'],
        ['Queues at cafés and bakeries', 'New items and where ingredients come from', 'In-store pickup · a small treat'],
        ['Car dealership servicing', 'Maintenance basics and new car features', 'In-store pickup · labor credit'],
        ['Car washes', 'Paint care and paint protection film', 'In-store pickup · washer fluid'],
        ['Hair salons', 'Hair care and new styles', 'In-store pickup · trial size'],
        ['Nail and beauty salons', 'Care tips and new treatments', 'In-store pickup · discount next time'],
        ['Waiting rooms at hospitals and clinics', 'General health knowledge (no medical advice)', 'In-store pickup · health gift set'],
        ['Hotel front desks', 'Hidden hotel services and the neighborhood', 'In-store pickup · late checkout'],
        ['Queues at sights and museums', 'Stories behind the sights and tips to avoid pitfalls', 'In-store pickup · souvenir discount'],
        ['Phone shops and carrier counters', 'Differences between models and protection tips', 'In-store pickup · accessory discount'],
        ['Gym front desks', 'How to use equipment and proper form', 'In-store pickup · one trial class'],
      ] },
      { id: 'after', icon: 'gift', title: CAT[2], text: 'Buyers stop seeing the same ad and learn to get more out of what they bought', items: [
        ['After buying a camera', 'Choosing lenses and advanced photography', 'Digital prize · lens coupon'],
        ['After buying an appliance', 'Care, cleaning and consumables', 'Digital prize · consumables discount'],
        ['After buying coffee beans', 'Grinding and brewing parameters', 'In-store pickup · discount on your next beans'],
        ['After subscribing to software', 'Advanced features and time-saving tricks', 'Platform Kudos'],
        ['After taking delivery of a car', 'New car features, one by one', 'In-store pickup · first service discount'],
      ] },
      { id: 'paths', icon: 'tree', title: CAT[3], text: 'Basics before advanced: pass one quiz to unlock the next, and save the best rewards for people who really know', items: [
        ['Mechanical keyboard experience tree', 'Switch basics, then a geek track and an office track', 'Digital prize · half-price kit coupon or office gift set'],
        ['The barista path', 'Coffee basics, then judging roast levels', 'In-store pickup · 20% off code, plus the achievement "Barista"'],
        ['Tea Drinker Levels', 'Beginner, intermediate, advanced, lit one level at a time', 'Quizzes and rewards exclusive to advanced Learners'],
        ['For returning Learners', 'Advanced content visible only to those who passed the previous quiz', 'Platform Kudos (more than the intro)'],
      ] },
      { id: 'certs', icon: 'medal', title: CAT[4], text: 'Passing lights up an achievement; certificates carry the name, achievement and issuer, and anyone can verify them online', items: [
        ['Official brand certification', 'Systematic knowledge of products and equipment', 'Achievement and certificate'],
        ['Questions co-written with experts or associations', 'What everyone in the industry is expected to know', 'Co-branded achievement and certificate'],
        ['Certificate holders only', 'Advanced quizzes open only to holders of an achievement', 'Bigger rewards'],
        ['A Learner\'s record', 'Achievements lit across many Sponsors', 'Certificates verifiable online'],
      ] },
      { id: 'teams', icon: 'briefcase', title: CAT[5], text: 'Sent only to staff emails: new processes and products, everyone answers once, results visible', items: [
        ['New hire onboarding', 'Company basics and safety rules', 'Achievement "Onboarded" and staff perks (in-store pickup)'],
        ['Service process updates', 'New services and procedures', 'In-store pickup · staff perks'],
        ['Pre-opening checks for chains', 'A short quiz each time: what to watch for today', 'Achievement and daily statistics'],
        ['Information security training', 'One a quarter: passwords, phishing and data', 'Achievement'],
        ['New product training for dealers and agents', 'Selling points and common questions', 'Platform Kudos'],
      ] },
      { id: 'hiring', icon: 'users', title: CAT[6], text: 'Candidates show interviewers the certificate\'s verification page and skip a round of basic interviews', items: [
        ['Industry knowledge certificate', 'The basics everyone in the industry should know', 'Certificate (verified online by interviewers)'],
        ['Hiring part-time staff', 'Job essentials and service standards', 'Achievement (as an entry requirement)'],
        ['Association skill certification', 'Assessment content set by the association', 'Certificate'],
      ] },
      { id: 'surveys', icon: 'doc', title: CAT[7], text: 'No right or wrong, rewarded only when complete; send only to an invitation list or a chosen region', items: [
        ['New flavor research', 'Answer a few questions after tasting', 'In-store pickup · one tasting'],
        ['Regulars\' satisfaction', 'Sent only to regulars on your invitation list', 'Digital prize · coupon'],
        ['Post-event follow-up', 'Sent only to the region of the event', 'Platform Kudos'],
        ['B2B needs research', 'Sent only to specified business emails', 'Digital prize · extended trial'],
      ] },
      { id: 'referrals', icon: 'hands', title: CAT[8], text: 'Learners who have lit "Can refer" send a link to friends; when a friend passes, the referrer is rewarded', items: [
        ['Café referrals', 'A friend passes "Autumn menu"', 'Referrer gets platform Kudos'],
        ['Beauty salon referrals for a treatment', 'A first-time friend passes the quiz', 'Referrer gets in-store pickup · one treatment'],
        ['Tutoring school referrals', 'A parent passes "Course introduction"', 'Referrer gets a cash reward'],
      ] },
      { id: 'local', icon: 'pin', title: CAT[9], text: 'Content meant for people nearby, delivered to people nearby', items: [
        ['Grand openings', 'Your story and signature items', 'In-store pickup · opening gift'],
        ['Trade shows and pop-ups', 'Scan on site to get to know the brand', 'In-store pickup · on-site gift'],
        ['Local specialties and tourism', 'Origin, season and how to enjoy them', 'Digital prize · specialty discount code'],
        ['Shared explainer videos', 'Explain the same thing with another Sponsor\'s shared video (exposure fee)', 'Your reward as usual'],
      ] },
    ],
  },

  ai: {
    open: 'AI consultation',
    title: 'AI consultation',
    close: 'Close',
    left: '{n} answers left · free',
    usedUp: 'The {n} free answers are used up',
    greeting: 'Hello, I am {brand}\'s AI adviser. I will ask you {n} questions, then give you a plan for using {brand}.',
    lastOne: 'This is the last free answer; after it the AI gives you the plan.',
    write: 'Or write your own',
    writeFirst: 'Or write your own, for example "I run a tea shop in Yunnan"',
    send: 'Send',
    waitingHint: 'Tell us about your business: your industry, what you want, what is hard',
    thinking: 'The AI is answering',
    notAvailable: 'There is no such feature yet:',
    backTo: 'Back to the question:',
    failedTitle: 'The AI is busy and could not answer.',
    failedText: 'Please try again in a moment; this one is not counted in the {n} answers.',
    retry: 'Try again',
    loadFailed: 'The conversation could not be read. Please try again later.',
    notice: 'The conversation is processed by an AI service and kept by the platform to improve the service. Do not enter personal information.',
    noticeLink: 'AI notice',
    privacyLink: 'Privacy policy',
    plan: {
      title: 'Your plan',
      scope: 'Only with what {brand} has today',
      cases: 'Recommended cases',
      caseLink: 'Cases',
      learn: 'What they learn',
      get: 'Pass and get',
      steps: 'What to do',
      fees: 'How the fees work',
      feesText: 'No monthly fee. There are three platform fees: the delivery fee (by the number of people who start answering), the audience rule fee (by custom item and day) and the exposure fee (when you use a video another Sponsor shared); the rates are on your operator\'s price list. Becoming a Sponsor gives you 1,000 Kudos, and 5,000 more after business verification; they pay the platform fees first.',
      feesLink: 'About fees',
      next: 'Next step',
      become: 'Become a Sponsor',
    },
    areas: { QUIZ: 'Quiz', PUBLICATION: 'Publication', REWARD: 'Reward', SKILLS: 'Skill trees and achievements', AUDIENCE: 'Audience' },
    done: 'Your plan is ready, and the {n} free answers are used up. As a Sponsor you can go on asking in the Sponsor app (charged to your AI credit).',
    gift: 'Become a Sponsor and get 1,000 Kudos, and 5,000 more after business verification',
    closed: {
      home: 'The AI consultation is paused at the moment. Write to us and we will help you work out how to use it.',
      ask: 'Write to us and we will help you find the one that fits.',
      button: 'Contact us',
    },
    home: {
      title: 'Tell us about your business; the AI shows you how to use it',
      text: 'The AI asks you a few questions: your industry, what you sell, whether you have a shop, your biggest worry and the result you want. Then it gives you a plan that uses only what {brand} has today.',
      intro: 'I will ask you {n} questions, then give you a plan.',
      noSignUp: 'No sign-up.',
    },
  },
  legal: {
    version: 'Version', effective: 'Effective', updated: 'Last updated', from: 'Effective {date}', history: 'Version history', current: 'Current',
    view: 'View', old: 'This is an old version', backToCurrent: 'See the current version', governing: 'The English version governs; this translation is for reference',
    fallback: 'This document has no English version yet; the Japanese version is shown.', original: 'See the Japanese version', unpublished: 'Not yet published',
    failed: 'This document can\'t be loaded right now.', retry: 'Retry', toc: 'Contents', items: '{n} items', withdrawn: 'Withdrawn', close: 'Collapse',
    others: 'Other legal documents', question: 'Questions about this document? Write to us.', contact: 'Contact us',
  },

  // B13 广告形式对比（/compare/），文字照画板「B13 文案」
  comparePage: {
    "title1": "Spend your ad budget",
    "title2": "on the people who truly understand you",
    "lead": "Most ads cost the same whether or not anyone understood. On {brand}, only people who watch the video and answer correctly receive a reward, so every reward is spent on someone verified to understand you. This page sets out the problems of each common format and compares them point by point",
    "certainTitle": "What can be verified is understanding, not a purchase",
    "certainText": "No format can guarantee that people who see an ad will buy, and this page makes no such promise. What {brand} can verify is that everyone who receives a reward has answered correctly and understood what you wanted understood",
    "neutral": "This is a general description and does not refer to any company or platform",
    "toMatrix": "View the comparison table",
    "sidesTitle": "It is not only the payer who loses",
    "sidesText": "The same problems cost brands, media and viewers in different ways",
    "formatsTitle": "The problems of each format",
    "formatsText": "Seen from the brand, the media and the viewer; actual cases vary with practice and industry",
    "matrixTitle": "Comparison table",
    "matrixText": "The {brand} row lists only features that exist today; the other rows describe the general case",
    "format": "Format",
    "qb": "{brand}",
    "swipe": "Swipe sideways to see the whole table",
    "sizeTitle": "From national drinks brands to the shop on the corner",
    "sizeText": "However well known a brand is, a short quiz turns \"heard of it\" into \"understands it\"; a small shop gets the people nearby to really know it",
    "costTitle": "The cost of one person truly understanding you",
    "costText": "Estimates, shown as ranges. Prices are sourced, shares are assumptions, and the method is below the table",
    "estimate": "Estimate",
    "formulaTitle": "How the {brand} row is calculated",
    "assumeTitle": "Assumptions",
    "sourcesTitle": "Sources",
    "fees": "Pricing",
    "ctaTitle": "Put your next ad budget into people who understand you",
    "ctaText": "Start on your phone with \"How to become a Sponsor\"; pass it to become a Sponsor, then build your first quiz on a computer",
    "views": [
      "Brand",
      "Media",
      "Viewer"
    ],
    "payee": "Where the money goes",
    "payeeAnyway": ", whether or not anyone understood",
    "qbPayee": "Pays only once understanding is verified: the reward goes to whoever answered correctly",
    "sides": [
      {
        "icon": "coin",
        "items": [
          "Budget is spent on impressions nobody sees",
          "Bidding and competition keep pushing prices up",
          "Some traffic is generated by bots",
          "No way to prove the message was understood"
        ]
      },
      {
        "icon": "chart",
        "items": [
          "Attention is harder to win, so ads get more frequent and louder",
          "Ad fatigue grows and more people block ads",
          "Tighter privacy rules limit tracking and measurement",
          "Brands find the numbers hard to trust"
        ]
      },
      {
        "icon": "users",
        "items": [
          "Interrupted, and chased with the same product again and again",
          "Exaggerated claims that are hard to judge",
          "Data collected without real consent",
          "Even unnoticed ads cost something: they take screens, streets and budgets, and leave nothing behind"
        ]
      }
    ],
    "formats": [
      {
        "id": "mass",
        "icon": "play",
        "name": "TV, radio and print",
        "brand": "You pay for airtime and space whether or not anyone understands; production and airtime are costly, out of reach for small budgets",
        "media": "More breaks mean more channel-switching, skipping and phone-checking; audiences are estimated from samples",
        "viewer": "\"Just as it gets good, an ad that has nothing to do with me cuts in\"",
        "payee": "Broadcasters' and publishers' slots",
        "matrix": [
          "Airtime or space",
          "No",
          "Seconds of airtime or one page",
          "Broad, hard to target",
          "Relies on brand recall",
          "Estimated ratings or readership"
        ]
      },
      {
        "id": "outdoor",
        "icon": "pin",
        "name": "Outdoor and transit",
        "brand": "You pay by place and period; many pass by, few see it and remember",
        "media": "Billboards and carriage ads multiply and compete for the same glance; footfall can only be estimated",
        "viewer": "\"Ads cover the streets and the trains; it just feels cluttered\"",
        "payee": "The owners of the ad space",
        "matrix": [
          "Location and period",
          "No",
          "A line and an image",
          "Passers-by",
          "Relies on brand recall",
          "Estimated footfall"
        ]
      },
      {
        "id": "flyers",
        "icon": "doc",
        "name": "Flyers and leaflets",
        "brand": "Printing and delivery are paid per copy; most are thrown away unread",
        "media": "Delivery relies on people; the effect can only be guessed from coupons returned",
        "viewer": "\"My mailbox is stuffed with flyers I don't need; I throw out the whole pile\"",
        "payee": "Printing and delivery",
        "matrix": [
          "Copies printed and delivered",
          "No",
          "One sheet",
          "People in the delivery area",
          "Coupons and an address",
          "Coupons returned"
        ]
      },
      {
        "id": "search",
        "icon": "search",
        "name": "Search ads",
        "brand": "You pay per click and bidding drives up popular terms; it reaches only people already searching",
        "media": "Invalid clicks exist, and whether a click led to understanding cannot be seen",
        "viewer": "\"The top results are all ads; I have to work out which one I actually wanted\"",
        "payee": "Bids on the search service",
        "matrix": [
          "Clicks",
          "No",
          "A few lines and a landing page",
          "People already searching",
          "A click to the website",
          "Impressions, clicks, conversions"
        ]
      },
      {
        "id": "feed",
        "icon": "share",
        "name": "Social-feed and display ads",
        "brand": "You pay per impression or click, even when people scroll past; some traffic is generated by bots",
        "media": "The more ads, the more people tune them out; blockers and privacy rules limit tracking, and the numbers are hard to trust",
        "viewer": "\"Ads I dislike keep coming, and they know things about me I never agreed to share\"",
        "payee": "Feeds and ad networks",
        "matrix": [
          "Impressions or clicks",
          "No",
          "An image or a few seconds of video",
          "Inferred interests",
          "A click to the website",
          "Impressions and clicks (limited by privacy rules)"
        ]
      },
      {
        "id": "video",
        "icon": "frame",
        "name": "Short-video and pre-roll ads",
        "brand": "Skippable after seconds, often only the opening is seen; a view is not understanding",
        "media": "To avoid the skip, openings get louder, and viewers grow tired",
        "viewer": "\"I already bought it, yet its ads keep following me; it puts me off\"",
        "payee": "Video services and ad networks",
        "matrix": [
          "Impressions or views",
          "No",
          "The seconds before a skip",
          "Inferred interests",
          "A click to the website",
          "Views and completion"
        ]
      },
      {
        "id": "kol",
        "icon": "users",
        "name": "Influencers and KOL",
        "brand": "Priced by follower count, which can be inflated; the message is retold by someone else and hard to check",
        "media": "Promotion and genuine recommendation blur together, and trust falls",
        "viewer": "\"I can't tell a real recommendation from a paid ad\"",
        "payee": "Influencers and agencies",
        "matrix": [
          "A fee set by follower count",
          "No",
          "One post",
          "Their followers",
          "Referral links and codes",
          "Engagement (may be inflated)"
        ]
      },
      {
        "id": "coupon",
        "icon": "code",
        "name": "Coupon and discount platforms",
        "brand": "Draws bargain hunters; discounts cut margins and commissions keep coming",
        "media": "A race of discounts pushes brands to cut prices again and again",
        "viewer": "\"I won't buy at full price; I just wait for the next deal\"",
        "payee": "Discounts and fees",
        "matrix": [
          "Discounts and commission",
          "No",
          "A price and a few words",
          "People comparing prices",
          "The discount",
          "Coupons claimed and used"
        ]
      },
      {
        "id": "loyalty",
        "icon": "coin",
        "name": "Points and loyalty programmes",
        "brand": "Works only on people who already come; point liabilities keep building up",
        "media": "Too many programmes with complex rules; most cards go unused",
        "viewer": "\"My wallet and phone are full of member cards; I can't remember any of the rules\"",
        "payee": "Members who already come",
        "matrix": [
          "Points and running costs",
          "No",
          "Very little",
          "Existing members",
          "Point redemption",
          "Members' purchase records"
        ]
      },
      {
        "id": "mail",
        "icon": "mail",
        "name": "Email and SMS",
        "brand": "Only for a consented list, and an open does not show the message was understood",
        "media": "The more you send, the more is treated as spam, and fewer messages arrive",
        "viewer": "\"So many promotions that important mail gets buried\"",
        "payee": "Sending services",
        "matrix": [
          "Sending costs",
          "No",
          "One message",
          "A consented list",
          "A link",
          "Opens and clicks"
        ]
      },
      {
        "id": "sampling",
        "icon": "store",
        "name": "In-store sampling and tastings",
        "brand": "Needs staff, space and samples, so each round is small; whether people come back is hard to track",
        "media": "Floor space and staff time are limited, so it is hard to run often",
        "viewer": "\"Once I taste it I get a sales pitch, and walking away feels awkward\"",
        "payee": "Staff, space and samples",
        "matrix": [
          "Staff, space and samples",
          "Can ask in person, but nothing is recorded",
          "Explained in person",
          "People on site",
          "Buying on the spot",
          "Samples handed out"
        ]
      }
    ],
    "dims": [
      "What you pay for",
      "Understanding verified",
      "Depth of the message",
      "Who is reached",
      "What follows",
      "Data you get back"
    ],
    "qbRow": [
      "Pays only once understanding is verified: rewards go only to those who answer correctly",
      "Understanding counts only when they answer correctly, once per person",
      "A video plus a few questions, each with an explanation",
      "Profile questions, region, language, level or an invitation list find people who want to learn about you",
      "People who understand you collect their reward: in store, in cash, as a digital prize or platform-paid Kudos; whether they buy is up to them",
      "How many understood which point, by day, question and skill point; never who answered what"
    ],
    "cost": {
      "head": [
        "Format and pricing",
        "Published price",
        "Per 1,000 people",
        "Assumed: share who truly understand",
        "Cost per person who truly understands you",
        "Of which goes to that person"
      ],
      "rows": [
        [
          "Video ads · per impression",
          "Hundreds to over 1,000 yen per 1,000 impressions [1]",
          "¥400–1,000",
          "1–5%",
          "¥8–100",
          "¥0"
        ],
        [
          "Video ads · per view",
          "A few yen to tens of yen per view [1]",
          "¥3,000–30,000",
          "5–20%",
          "¥15–600",
          "¥0"
        ],
        [
          "Search ads · per click",
          "About 120–700 yen per click; the source gives US results [2]",
          "¥120,000–700,000",
          "10–30%",
          "¥400–7,000",
          "¥0"
        ],
        [
          "Flyers · per copy delivered",
          "3–10 yen per copy, printing extra [3]",
          "¥3,000–10,000",
          "1–5%",
          "¥60–1,000",
          "¥0"
        ]
      ],
      "qb": [
        "{brand} · by people who start and people who pass",
        "Delivery fee d (the operator's price list) plus the reward R you set (see Pricing)",
        "¥55,000–260,000",
        "Pass rate p 50–80%, verified by correct answers",
        "¥106–340",
        "¥100–300 (the reward)"
      ],
      "formula": [
        "Cost per person who truly understands you = R + d ÷ p",
        "Per 1,000 people who start = 1,000 × (d + p × R)"
      ],
      "assume": [
        "R: the reward value, assumed at ¥100–300 per person; you set it",
        "d: the delivery fee per person who starts, assumed at ¥5–20; the real price is on the operator's list (proportional to the reward, with a floor and ceiling)",
        "p: the share of starters who pass, assumed at 50–80%",
        "Without custom items or another sponsor's shared video there is no audience-rule or exposure fee; the platform takes no cut of rewards",
        "For the other formats, the \"share who truly understand\" is this page's own assumption with no source; replace it with your own data",
        "For the other formats, \"1,000 people\" means 1,000 impressions, views, clicks or copies, so one person may count more than once"
      ],
      "notEstimated": "TV is priced per airing (about 250,000–1,000,000 yen per 15-second spot on major Kanto stations [4]) and influencers per post (a few thousand to tens of thousands of yen for 1,000–10,000 followers [5]); the cost per 1,000 depends on actual audiences, so this table does not estimate it",
      "disclaimer": "All figures are estimates from published sources and this page's assumptions. Actual results vary by industry, content and delivery, and nothing here is a guarantee. Prices are as of each source's publication and may have changed",
      "sources": [
        [
          "[1]",
          "sienca，视频广告的费用行情（2025-02-06）",
          "https://sienca.jp/blog/internetad/youtube-ads-benchmarkreport/"
        ],
        [
          "[2]",
          "PRONIアイミツ「リスティング広告のクリック単価とは？相場や決め方を解説」（更新2025-01-08）",
          "https://imitsu.jp/cost/net-adagency/article/listing"
        ],
        [
          "[3]",
          "PRONIアイミツ「ポスティングの費用相場はいくら？」（更新2026-01-08）",
          "https://imitsu.jp/cost/dm/article/posting"
        ],
        [
          "[4]",
          "PRONIアイミツ「テレビの広告費はいくらかかる？算出方法も解説」（更新2025-01-08）",
          "https://imitsu.jp/matome/movie/tv-advertisingexpenses"
        ],
        [
          "[5]",
          "atsoho「PR案件の相場はフォロワー単価だけでなく使用期間で上下する」（2026-02-12，更新2026-12-10）",
          "https://atsoho.com/blog/influencer-pr-tanka"
        ]
      ]
    }
  },
}
