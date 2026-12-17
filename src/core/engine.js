// SewaGuide checklist engine, version 0.
// Pure functions, no AI. The same answers always give the same checklist.
// A condition is evaluated to true, false, or undefined (undefined = the answer is not known yet).
//
// This one file is used by the desktop app, the website and the tests:
// in Node it is loaded with require(), in the browser it creates the global SewaEngine.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SewaEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function evaluateCondition(condition, facts) {
    if (!condition) {
      return true; // no condition means the document is always needed
    }

    if (condition.all) {
      const results = condition.all.map((c) => evaluateCondition(c, facts));
      if (results.includes(false)) return false;
      if (results.includes(undefined)) return undefined;
      return true;
    }

    if (condition.any) {
      const results = condition.any.map((c) => evaluateCondition(c, facts));
      if (results.includes(true)) return true;
      if (results.includes(undefined)) return undefined;
      return false;
    }

    if (condition.not) {
      const inner = evaluateCondition(condition.not, facts);
      return inner === undefined ? undefined : !inner;
    }

    if (condition.fact !== undefined) {
      const value = facts[condition.fact];
      if (value === undefined) return undefined;
      if (condition.equals !== undefined) return value === condition.equals;
      if (condition.in !== undefined) return condition.in.includes(value);
      throw new Error('Condition for fact "' + condition.fact + '" needs equals or in');
    }

    throw new Error('Unknown condition: ' + JSON.stringify(condition));
  }

  // Returns { required: [...], notRequired: [...], needsAnswer: [...] }
  function buildChecklist(service, facts) {
    const required = [];
    const notRequired = [];
    const needsAnswer = [];

    for (const doc of service.documents) {
      const result = evaluateCondition(doc.condition, facts);
      if (result === true) required.push(doc);
      else if (result === false) notRequired.push(doc);
      else needsAnswer.push(doc);
    }

    return { required, notRequired, needsAnswer };
  }

  return { evaluateCondition, buildChecklist };
});
