import faqData from "@/data/faq.json";

export type FAQ = {
  id: string;
  question: string;
  answer: string;
  keywords: string[];
};

const faqs = faqData as FAQ[];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getWords(text: string): string[] {
  return normalize(text)
    .split(" ")
    .filter((word) => word.length > 2);
}

export function searchKnowledge(
  userQuestion: string,
  limit = 3
): FAQ[] {
  const question = normalize(userQuestion);
  const questionWords = new Set(getWords(question));

  const scored = faqs.map((faq) => {
    const searchableText = normalize(
      `${faq.question} ${faq.answer} ${faq.keywords.join(" ")}`
    );

    let score = 0;

    // Exact phrase matches receive a stronger score.
    if (searchableText.includes(question)) {
      score += 5;
    }

    // Keyword and word overlap.
    const faqWords = new Set(getWords(searchableText));

    for (const word of questionWords) {
      if (faqWords.has(word)) {
        score += 1;
      }
    }

    // Explicit keyword phrase matches.
    for (const keyword of faq.keywords) {
      const normalizedKeyword = normalize(keyword);

      if (
        normalizedKeyword &&
        question.includes(normalizedKeyword)
      ) {
        score += 3;
      }
    }

    return { faq, score };
  });

  return scored
    .filter((item) => item.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.faq);
}