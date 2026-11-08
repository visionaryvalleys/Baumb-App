import type { Metadata } from "next";
import { LegalDoc } from "@/components/legal-doc";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <LegalDoc title="Privacy" updated="19 October 2026">
      <p>Ostin is a training and food journal operated from India. This notice explains what the account stores and what is sent to the AI provider. It is written for the Digital Personal Data Protection Act, 2023.</p>
      <h2 className="text-lg text-white">What you give us</h2>
      <p>Your name, email, and a password if you set one. The password is stored as a one-way scrypt hash. We cannot read it. You can instead sign in with Google. Google receives that sign-in and returns your name and the verified email. Ostin does not receive your Google password. You also give body details, a goal, meals, workouts, weight, injuries and conditions. Those records are health-related. They are used to run your journal and are not sold.</p>
      <h2 className="text-lg text-white">AI features</h2>
      <p>AI features run only after you allow them. Ostin records when you did. They use the model provider configured for this deployment: Google Gemini, OpenAI, or Anthropic.</p>
      <p>Meal estimates: the sentence you typed, and a photo if you added one, is sent to the provider. The photo is not saved on Ostin. The numbers are saved only after you tap Add.</p>
      <p>Ostin Trainer: your question and the earlier turns of the conversation are sent with a summary of your journal: first name, age, sex, height, activity level, equipment, recent weight, goal, plan targets, strength test results, today&apos;s food, the last week&apos;s food, steps, sleep and workouts, and any current break. The conversation is kept only in this browser tab.</p>
      <p>Food lookup: a food name you type that Ostin doesn&apos;t know yet is sent without anything about you, and the answer may be added to the shared food list.</p>
      <p>For each AI request Ostin keeps the feature used, the provider and model, the amount of text processed, the time taken and whether it worked. It does not keep the question, the photo or the answer. These records are deleted after 90 days. If no model key is configured, the request is refused and nothing is sent.</p>
      <p>Progress photos you choose to keep are a separate store. They stay in private object storage until you delete them or you delete the account.</p>
      <h2 className="text-lg text-white">Account and security</h2>
      <p>A single httpOnly session cookie keeps you signed in. Sign-in and the journal are sent over HTTPS in production. Database queries use parameters. Sign-up, sign-in and AI requests are rate limited. The journal itself is in Postgres. We do not use it for advertising.</p>
      <p>If you forget a password, Ostin emails a one-time code to the email on the account. The code is stored only as a hash, expires quickly, and works only after the password reset page from that email is opened. Other sessions are signed out when the password changes.</p>
      <h2 className="text-lg text-white">How long, and how to erase it</h2>
      <p>The journal stays while the account is open. In Settings you can delete the account. That removes the user, the session, the journal and stored progress photos. A board score tied to the account goes with it. Payment records are not kept, because Ostin does not take card payments.</p>
      <h2 className="text-lg text-white">Your rights</h2>
      <p>You can see and correct most of the journal yourself. You can delete the account. You can withdraw consent to AI features by writing to the address in the app settings, or by deleting the account. To ask for a copy or to raise a complaint, write to the address in the app settings. We aim to answer within 30 days. These terms are governed by the laws of India.</p>
    </LegalDoc>
  );
}
