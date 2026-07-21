import { PersonalMemoryEngine, ContactRelation } from "./PersonalMemoryEngine";

// Levenshtein distance
export function getLevenshteinDistance(a: string, b: string): number {
  const tmp: number[][] = [];
  let i: number, j: number;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  for (i = 0; i <= a.length; i++) tmp[i] = [i];
  for (j = 0; j <= b.length; j++) tmp[0][j] = j;
  for (i = 1; i <= a.length; i++) {
    for (j = 1; j <= b.length; j++) {
      tmp[i][j] = Math.min(
        tmp[i - 1][j] + 1, // deletion
        tmp[i][j - 1] + 1, // insertion
        tmp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1) // substitution
      );
    }
  }
  return tmp[a.length][b.length];
}

export interface ContactResolutionResult {
  matchType: 'EXACT' | 'LEARNED' | 'NICKNAME' | 'PHONE_NUMBER' | 'STARTS_WITH' | 'CONTAINS' | 'FUZZY' | 'NONE' | 'AMBIGUOUS';
  resolvedName: string;
  phoneNumber?: string;
  matchedContacts: string[];
  reason: string;
  confidence: number; // 0 to 100
  status: 'CONFIDENT' | 'CLARIFY' | 'CONTACT_NOT_CONFIDENT';
}

export class ContactResolver {
  /**
   * Static directory of contact names to phone numbers to support Direct Chat Pipeline.
   */
  public static getPhoneNumberForContact(name: string): string | undefined {
    const CONTACT_PHONE_NUMBERS: Record<string, string> = {
      "Ryan Gosling": "+15550199",
      "Ryan Reynolds": "+15550201",
      "Ryan Murphy": "+15550302",
      "Sarah Connor": "+15550403",
      "Sarah Jenkins": "+15550504",
      "Ali Khan": "+923001234567",
      "Ali Raza": "+923007654321",
      "Ahmed Gym": "+15550808",
      "Ahmed CS": "+15550909",
      "Family Group": "+15551212",
      "Office Group": "+15553434"
    };

    // Case-insensitive lookup
    const foundEntry = Object.entries(CONTACT_PHONE_NUMBERS).find(
      ([key]) => key.toLowerCase() === name.toLowerCase()
    );
    return foundEntry ? foundEntry[1] : undefined;
  }

  /**
   * Resolves a contact name query using a multi-strategy fallback pipeline with precise confidence.
   */
  public static resolve(query: string, deviceContacts: string[]): ContactResolutionResult {
    const queryClean = query.toLowerCase().replace(/^(my|the)\s+/i, "").trim();
    if (!queryClean) {
      return {
        matchType: 'NONE',
        resolvedName: '',
        matchedContacts: [],
        reason: 'Empty query.',
        confidence: 0,
        status: 'CONTACT_NOT_CONFIDENT'
      };
    }

    // Ensure all device contacts are unique
    const uniqueContacts = Array.from(new Set([...deviceContacts]));

    // Check if query is already a phone number
    const isPhonePattern = /^\+?[0-9\s-]{7,15}$/.test(queryClean.replace(/\s+/g, ""));
    if (isPhonePattern) {
      const sanitizedPhone = queryClean.replace(/[\s-]/g, "");
      // Try reverse lookup name if any
      let matchedName = sanitizedPhone;
      const foundNameEntry = Object.entries({
        "Ryan Gosling": "+15550199",
        "Ryan Reynolds": "+15550201",
        "Ryan Murphy": "+15550302",
        "Sarah Connor": "+15550403",
        "Sarah Jenkins": "+15550504",
        "Ali Khan": "+923001234567",
        "Ali Raza": "+923007654321",
        "Ahmed Gym": "+15550808",
        "Ahmed CS": "+15550909",
        "Family Group": "+15551212",
        "Office Group": "+15553434"
      }).find(([_, phone]) => phone.replace(/[\s-]/g, "") === sanitizedPhone);

      if (foundNameEntry) {
        matchedName = foundNameEntry[0];
      }

      return {
        matchType: 'PHONE_NUMBER',
        resolvedName: matchedName,
        phoneNumber: sanitizedPhone,
        matchedContacts: [matchedName],
        reason: `Direct phone number match: ${sanitizedPhone}`,
        confidence: 96,
        status: 'CONFIDENT'
      };
    }

    // Load personal memory contacts for relationship/nickname mapping
    let personalContacts: ContactRelation[] = [];
    try {
      personalContacts = PersonalMemoryEngine.getMemoryData().contacts || [];
    } catch (e) {
      console.warn("Failed to retrieve personal memory contacts", e);
    }

    // 1. EXACT MATCH on Name (100% Confidence)
    const exactNameMatch = uniqueContacts.find(c => c.toLowerCase() === queryClean);
    if (exactNameMatch) {
      this.learnContact(queryClean, exactNameMatch);
      return {
        matchType: 'EXACT',
        resolvedName: exactNameMatch,
        phoneNumber: this.getPhoneNumberForContact(exactNameMatch),
        matchedContacts: [exactNameMatch],
        reason: `Exact match found for name: "${exactNameMatch}"`,
        confidence: 100,
        status: 'CONFIDENT'
      };
    }

    // 2. ALIAS / LEARNED NICKNAME MATCH from Personal Memory (98% Confidence)
    const exactRelationMatch = personalContacts.find(c => c.relation.toLowerCase() === queryClean);
    if (exactRelationMatch) {
      const devMatch = uniqueContacts.find(c => c.toLowerCase().includes(exactRelationMatch.name.toLowerCase()) || exactRelationMatch.name.toLowerCase().includes(c.toLowerCase()));
      const resolved = devMatch || exactRelationMatch.name;
      this.learnContact(queryClean, resolved);
      return {
        matchType: 'NICKNAME',
        resolvedName: resolved,
        phoneNumber: this.getPhoneNumberForContact(resolved),
        matchedContacts: [resolved],
        reason: `Resolved nickname "${query}" to "${resolved}" (relation: ${exactRelationMatch.relation})`,
        confidence: 98,
        status: 'CONFIDENT'
      };
    }

    // 3. PREVIOUS SUCCESSFUL CONTACT / LEARNED MAP from local storage (96% Confidence)
    try {
      const learnedStr = localStorage.getItem("toseef_learned_contacts");
      if (learnedStr) {
        const learnedContacts = JSON.parse(learnedStr);
        if (learnedContacts[queryClean]) {
          const learnedName = learnedContacts[queryClean];
          if (uniqueContacts.includes(learnedName)) {
            return {
              matchType: 'LEARNED',
              resolvedName: learnedName,
              phoneNumber: this.getPhoneNumberForContact(learnedName),
              matchedContacts: [learnedName],
              reason: `Resolved via previously learned contact for "${query}": "${learnedName}"`,
              confidence: 96,
              status: 'CONFIDENT'
            };
          }
        }
      }
    } catch (e) {
      console.warn("Failed to parse learned contacts", e);
    }

    // Partial memory lookup
    const partialRelationMatch = personalContacts.find(c => 
      c.relation.toLowerCase().includes(queryClean) || 
      queryClean.includes(c.relation.toLowerCase())
    );
    if (partialRelationMatch) {
      const devMatch = uniqueContacts.find(c => c.toLowerCase().includes(partialRelationMatch.name.toLowerCase()) || partialRelationMatch.name.toLowerCase().includes(c.toLowerCase()));
      const resolved = devMatch || partialRelationMatch.name;
      this.learnContact(queryClean, resolved);
      return {
        matchType: 'NICKNAME',
        resolvedName: resolved,
        phoneNumber: this.getPhoneNumberForContact(resolved),
        matchedContacts: [resolved],
        reason: `Resolved partial nickname match for "${query}" to "${resolved}"`,
        confidence: 98,
        status: 'CONFIDENT'
      };
    }

    // 4. STARTS WITH MATCH (94% or 85% Confidence)
    const startsWithMatches = uniqueContacts.filter(c => c.toLowerCase().startsWith(queryClean));
    if (startsWithMatches.length === 1) {
      this.learnContact(queryClean, startsWithMatches[0]);
      return {
        matchType: 'STARTS_WITH',
        resolvedName: startsWithMatches[0],
        phoneNumber: this.getPhoneNumberForContact(startsWithMatches[0]),
        matchedContacts: startsWithMatches,
        reason: `Single starts-with match: "${startsWithMatches[0]}"`,
        confidence: 94, // 70-95% requires clarification
        status: 'CLARIFY'
      };
    } else if (startsWithMatches.length > 1) {
      const limited = startsWithMatches.slice(0, 3);
      const isHighlyConfident = startsWithMatches.length <= 3;
      return {
        matchType: 'AMBIGUOUS',
        resolvedName: '',
        matchedContacts: limited,
        reason: `Ambiguous starts-with matches for "${query}".`,
        confidence: isHighlyConfident ? 85 : 65,
        status: isHighlyConfident ? 'CLARIFY' : 'CONTACT_NOT_CONFIDENT'
      };
    }

    // 5. CONTAINS MATCH (91% or 80% Confidence)
    const containsMatches = uniqueContacts.filter(c => c.toLowerCase().includes(queryClean));
    if (containsMatches.length === 1) {
      this.learnContact(queryClean, containsMatches[0]);
      return {
        matchType: 'CONTAINS',
        resolvedName: containsMatches[0],
        phoneNumber: this.getPhoneNumberForContact(containsMatches[0]),
        matchedContacts: containsMatches,
        reason: `Single contains match: "${containsMatches[0]}"`,
        confidence: 91, // 70-95% requires clarification
        status: 'CLARIFY'
      };
    } else if (containsMatches.length > 1) {
      const limited = containsMatches.slice(0, 3);
      const isHighlyConfident = containsMatches.length <= 3;
      return {
        matchType: 'AMBIGUOUS',
        resolvedName: '',
        matchedContacts: limited,
        reason: `Ambiguous contains matches for "${query}".`,
        confidence: isHighlyConfident ? 80 : 60,
        status: isHighlyConfident ? 'CLARIFY' : 'CONTACT_NOT_CONFIDENT'
      };
    }

    // 6. FUZZY MATCH (75% or 70% Confidence)
    const fuzzyMatches: { contact: string; distance: number }[] = [];
    for (const contact of uniqueContacts) {
      const words = contact.toLowerCase().split(/\s+/);
      let minWordDist = 999;
      for (const word of words) {
        const dist = getLevenshteinDistance(queryClean, word);
        if (dist < minWordDist) {
          minWordDist = dist;
        }
      }
      
      const fullDist = getLevenshteinDistance(queryClean, contact.toLowerCase());
      const bestDist = Math.min(minWordDist, fullDist);
      const maxDistAllowed = queryClean.length <= 4 ? 1 : 2;
      if (bestDist <= maxDistAllowed) {
        fuzzyMatches.push({ contact, distance: bestDist });
      }
    }

    // Sort by ascending distance
    fuzzyMatches.sort((a, b) => a.distance - b.distance);
    const bestFuzzyMatches = fuzzyMatches.map(m => m.contact);

    if (bestFuzzyMatches.length === 1) {
      this.learnContact(queryClean, bestFuzzyMatches[0]);
      return {
        matchType: 'FUZZY',
        resolvedName: bestFuzzyMatches[0],
        phoneNumber: this.getPhoneNumberForContact(bestFuzzyMatches[0]),
        matchedContacts: bestFuzzyMatches,
        reason: `Single fuzzy match: "${bestFuzzyMatches[0]}"`,
        confidence: 75, // 70-95% requires clarification
        status: 'CLARIFY'
      };
    } else if (bestFuzzyMatches.length > 1) {
      const limited = bestFuzzyMatches.slice(0, 3);
      const isHighlyConfident = bestFuzzyMatches.length <= 3;
      return {
        matchType: 'AMBIGUOUS',
        resolvedName: '',
        matchedContacts: limited,
        reason: `Ambiguous fuzzy matches for "${query}".`,
        confidence: isHighlyConfident ? 70 : 50,
        status: isHighlyConfident ? 'CLARIFY' : 'CONTACT_NOT_CONFIDENT'
      };
    }

    // 7. NONE FOUND (0% Confidence)
    return {
      matchType: 'NONE',
      resolvedName: '',
      matchedContacts: [],
      reason: `No contact found matching "${query}".`,
      confidence: 0,
      status: 'CONTACT_NOT_CONFIDENT'
    };
  }

  /**
   * Helper to learn a contact name relationship for future query resolutions
   */
  public static learnContact(query: string, name: string): void {
    const queryClean = query.toLowerCase().replace(/^(my|the)\s+/i, "").trim();
    if (!queryClean || !name) return;
    try {
      const learnedStr = localStorage.getItem("toseef_learned_contacts") || "{}";
      const learned = JSON.parse(learnedStr);
      learned[queryClean] = name;
      localStorage.setItem("toseef_learned_contacts", JSON.stringify(learned));
    } catch (e) {
      console.warn("Failed to save learned contact", e);
    }
  }
}
