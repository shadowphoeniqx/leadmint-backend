import { CampaignInput, EnrichedCompany, LeadScore } from '../types/index.js';
import { getTextFromOpenAI } from './openai.service.js';

export async function draftOutreach(campaign: CampaignInput, lead: EnrichedCompany, score: LeadScore): Promise<string> {
  const fallback = `Subject: Quick idea for ${lead.companyName}\n\nHi,\n\nI noticed ${lead.companyName} and thought there may be a fit based on your public business information. We help ${campaign.targetCustomer || 'businesses'} with ${campaign.painPointSolved}.\n\nWould it be worth a quick conversation to see if this could support your ${campaign.campaignGoal}?\n\nKind regards`;

  return getTextFromOpenAI(
    'You write concise, compliant B2B outreach emails. Do not claim facts that are not provided. Do not use deceptive wording. Include no more than 120 words.',
    JSON.stringify({ campaign, lead, score }),
    fallback
  );
}
