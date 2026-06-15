import assert from 'node:assert/strict';
import test from 'node:test';
import { extractEmails, extractPhones, filterEmailsForWebsite, looksGenericEmail } from './extractors.js';

test('extractEmails keeps public emails and filters placeholders', () => {
  assert.deepEqual(extractEmails('Email hello@acme.co.uk or test@example.com'), ['hello@acme.co.uk']);
  assert.equal(looksGenericEmail('hello@acme.co.uk'), true);
  assert.equal(looksGenericEmail('jane@acme.co.uk'), false);
});

test('extractEmails filters escaped HTML artefacts around addresses', () => {
  assert.deepEqual(
    extractEmails('u003esales@normie.co.uk u003elettings@normie.co.uk sales@normie.co sales@normie.co.ukcontact'),
    ['sales@normie.co.uk', 'lettings@normie.co.uk']
  );
});

test('extractPhones filters obvious numeric noise', () => {
  assert.deepEqual(
    extractPhones('Call +44 20 7946 0958 or 01612364422, not 1111111111, 3505507509501, or 985146976'),
    ['+44 20 7946 0958', '01612364422']
  );
});

test('filterEmailsForWebsite prefers company domain contacts over agency artefacts', () => {
  assert.deepEqual(
    filterEmailsForWebsite(
      ['webmaster@brightlogic.co.uk', 'info@stevensonwhyte.co.uk', 'james@stevensonwhyte.co.uk'],
      'https://www.stevensonwhyte.co.uk/contact.aspx'
    ),
    ['info@stevensonwhyte.co.uk', 'james@stevensonwhyte.co.uk']
  );
});

test('filterEmailsForWebsite drops off-domain non-mailbox contacts when no company email exists', () => {
  assert.deepEqual(
    filterEmailsForWebsite(['sankar@starberry.tv'], 'https://www.leaders.co.uk/'),
    []
  );
});
