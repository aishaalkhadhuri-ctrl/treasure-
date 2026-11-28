/*
 * Question bank — loaded ONLY by host.html (teacher). Players never load this file,
 * and the correct answer is only written to the database after a round ends.
 */
window.TV = window.TV || {};
TV.QUESTIONS = [
  { text: "Sara ______ to school every morning.",
    options: { A: "go", B: "goes", C: "going", D: "gos" },
    answer: "B",
    explain: "We add -s or -es to the verb with he, she, or it in the present simple." },

  { text: "My friends ______ football after school.",
    options: { A: "plays", B: "playing", C: "play", D: "playes" },
    answer: "C",
    explain: "We use the base form of the verb with plural subjects." },

  { text: "Which sentence is correct?",
    options: { A: "She like English.", B: "She liking English.", C: "She likies English.", D: "She likes English." },
    answer: "D",
    explain: "With she, we add -s to the verb like." },

  { text: "Ahmed and Ali ______ their homework every day.",
    options: { A: "do", B: "does", C: "doing", D: "dos" },
    answer: "A",
    explain: "Two people joined by and form a plural subject, so we use do." },

  { text: "My mother ______ TV every evening.",
    options: { A: "watch", B: "watchs", C: "watches", D: "watching" },
    answer: "C",
    explain: "We add -es to verbs ending in -ch with a third-person singular subject." },

  { text: "Which sentence is incorrect?",
    options: { A: "He drinks milk.", B: "They lives in Oman.", C: "We speak English.", D: "She reads books." },
    answer: "B",
    explain: "We use live, not lives, with they. The correct sentence is: They live in Oman." },

  { text: "The children ______ happy today.",
    options: { A: "is", B: "am", C: "be", D: "are" },
    answer: "D",
    explain: "Children is a plural noun, so we use are." },

  { text: "My sister ______ like coffee.",
    options: { A: "doesn’t", B: "don’t", C: "isn’t", D: "aren’t" },
    answer: "A",
    explain: "We use doesn’t with he, she, or it, followed by the base form of the verb." },

  { text: "Each student ______ a notebook.",
    options: { A: "have", B: "having", C: "has", D: "haves" },
    answer: "C",
    explain: "Each student is singular, so we use has." },

  { text: "The books on the table ______ to my teacher.",
    options: { A: "belongs", B: "belong", C: "belonging", D: "belonges" },
    answer: "B",
    explain: "The subject is the books, which is plural, so we use belong." }
];
