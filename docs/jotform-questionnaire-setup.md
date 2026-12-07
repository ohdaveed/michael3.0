# Jotform setup steps done by hand

Jotform's editing tool builds pages and fields, but these settings did not reach the live forms when it tried (see the spec's "Tool capability findings"). Do each step in the Jotform builder, then check it on the public form.

## Form 2: Lehr Law: Social Security Numbers

Form: [builder](https://www.jotform.com/build/263405216042042) · [public](https://form.jotform.com/263405216042042)

David:

1. **Add the two number fields.** Jotform's AI refused to create them. After "Your email", add a Short Text field "Your Social Security number": required, Input Mask `###-##-####`. After "Spouse or partner's full legal name", add a Short Text field "Spouse or partner's Social Security number", Input Mask `###-##-####`.
2. **Unique names.** "Your full legal name" → `fulllegal`. "Your email" → `emailaddress`. (Field → Advanced → Field Details → Unique Name.)
3. **Condition.** Settings → Conditions → Show/Hide: show "Spouse or partner's full legal name" and "Spouse or partner's Social Security number" when "Is your spouse or partner planning with you?" is Yes.
4. **Emails.** Settings → Emails: delete any autoresponder. Keep the notification to Michael, and make sure it does not include the answers.

Michael, logged in as himself:

5. **Encrypt.** Settings → Form Settings → Encrypt Form Data. Choose the access code and keep it in your own password manager. A lost code can't be recovered.
6. **Test.** Submit once with the name "Test Client", email `test@example.com` and the number `000-00-0000`. Check the mask accepted it and that the submission opens with your code. Then delete that submission.
