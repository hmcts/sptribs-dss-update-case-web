import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import { isEmpty } from 'lodash';

import { Case, CaseDate } from '../case/case';

dayjs.extend(customParseFormat);

export type Validator = (value: string | string[] | CaseDate | Partial<Case> | File | undefined) => void | string;
export type DateValidator = (value: CaseDate | undefined) => void | string;

export type DateSubitemName = 'day' | 'month' | 'year';

export type ValidationErrorWithSubitems = {
  errorType: string;
  subitemNames: DateSubitemName[];
};

export type AnyType = any;
export const enum ValidationError {
  REQUIRED = 'required',
  NOT_SELECTED = 'notSelected',
  INVALID = 'invalid',
  NOT_NUMERIC = 'notNumeric',
  LESS = 'lessthan20',
  NOT_UPLOADED = 'NOT_UPLOADED',
  CONTAINS_MARKDOWN_LINK = 'containsMarkdownLink',
}

const DATE_SUBITEMS: DateSubitemName[] = ['day', 'month', 'year'];

/** `parseInt` and `+` are both overly permissive in different ways. Check both. */
const parseSmallInteger = (value: string): number | undefined => {
  const unitaryPlus = +value;
  const parsedInt = Number.parseInt(value, 10);
  if (unitaryPlus !== parsedInt) {
    return undefined;
  }
  return parsedInt;
};

const isLeapYear = (year: number): boolean => {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
};

export const isFieldFilledIn: Validator = value => {
  if (!value || (value as string).trim?.().length === 0) {
    return ValidationError.REQUIRED;
  }
};

export const atLeastOneFieldIsChecked: Validator = fields => {
  let _fields;
  if (Array.isArray(fields)) {
    _fields = fields;
    _fields = _fields.filter(nestedItem => nestedItem !== '');
  } else {
    _fields = fields;
  }
  if (!_fields || (_fields as []).length === 0) {
    return ValidationError.REQUIRED;
  }
};

export const areDateFieldsFilledIn: DateValidator = fields => {
  if (typeof fields !== 'object' || Object.keys(fields).length !== 3) {
    return ValidationError.REQUIRED;
  }
  const values = Object.values(fields);
  const allFieldsMissing = values.every(value => !value);
  if (allFieldsMissing) {
    return ValidationError.REQUIRED;
  }

  const someFieldsMissing = values.some(value => !value);
  if (someFieldsMissing) {
    if (!fields.day) {
      return 'incompleteDay';
    } else if (!fields.month) {
      return 'incompleteMonth';
    }
    return 'incompleteYear';
  }
};

export const isDateInputInvalid: DateValidator = date => {
  const invalid = 'invalidDate';
  if (!date) {
    return invalid;
  }

  for (const value in date) {
    if (isNaN(+date[value])) {
      return invalid;
    }
  }

  const year = parseInt(date.year, 10) || 0;
  const month = parseInt(date.month, 10) || 0;
  const day = parseInt(date.day, 10) || 0;
  if (year === 0 && month === 0 && day === 0) {
    return invalid;
  }
  if (!dayjs(`${year}-${month}-${day}`, 'YYYY-M-D', true).isValid()) {
    return invalid;
  }
};

export const isAlphaNumeric: Validator = value => {
  if (typeof value === 'string') {
    return !value.match(/^[a-zA-Z0-9_\s]*$/) ? 'invalid' : undefined;
  }
};

export const isNotNumeric: Validator = value => {
  if (value && !(value as string).match(/^\d+$/)) {
    return ValidationError.NOT_NUMERIC;
  }
};

export const normaliseCaseReference = (value: unknown): string | undefined => {
  if (typeof value === 'string') {
    const digits = value.replace(/[ -]/g, '');
    if (/^\d{16}$/.test(digits)) {
      return digits;
    }
  }
};

export const isDateInputNotFilled: DateValidator = date => {
  const invalid = 'invalidDate';
  if (!date) {
    return invalid;
  }

  if (isEmpty(date.day) || isEmpty(date.month) || isEmpty(date.year)) {
    return invalid;
  } else {
    return;
  }
};

export const isMarkDownLinkIncluded: Validator = value => {
  const valueToValidate = String(value);
  const firstIndex = valueToValidate.indexOf('[');
  const secondIndex = valueToValidate.indexOf(')');

  if (firstIndex !== -1 && secondIndex !== -1 && firstIndex < secondIndex) {
    const subStringToValidate = valueToValidate.substring(firstIndex, secondIndex + 1);
    if (subStringToValidate && new RegExp(/^\[(.*?)]\((https?:\/\/.*?)\)$/).exec(subStringToValidate)) {
      return ValidationError.CONTAINS_MARKDOWN_LINK;
    }
  }
};

export const isFieldLetters: Validator = value => {
  if (!(value as string).match(/^[\p{Script=Latin}'’\-\s]*$/gu)) {
    return 'invalid';
  }
};

export const containsInvalidCharacters: Validator = value => {
  if (value && (value as string).match(/[<>]/gu)) {
    return 'invalid';
  }
};

export const getDateInputErrorWithSubitems = (date: CaseDate | undefined): ValidationErrorWithSubitems | undefined => {
  if (!date) {
    return { errorType: ValidationError.REQUIRED, subitemNames: DATE_SUBITEMS };
  }

  const missingParts = DATE_SUBITEMS.filter(part => isEmpty(date[part]));
  if (missingParts.length > 0) {
    return { errorType: ValidationError.REQUIRED, subitemNames: missingParts };
  }

  const invalidParts = { day: false, month: false, year: false };

  const day = parseSmallInteger(date.day);
  const month = parseSmallInteger(date.month);
  const year = parseSmallInteger(date.year);

  invalidParts.day = day === undefined || day < 1 || day > 31;
  invalidParts.month = month === undefined || month < 1 || month > 12;
  invalidParts.year = year === undefined || year < 1000 || year > 9999;

  if (!invalidParts.day && !invalidParts.month) {
    const monthLength = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (day! > monthLength[month! - 1]) {
      invalidParts.day = true;
      invalidParts.month = true;
    }
  }

  if (!invalidParts.day && !invalidParts.month && !invalidParts.year) {
    if (day === 29 && month === 2 && !isLeapYear(year!)) {
      invalidParts.day = true;
      invalidParts.month = true;
      invalidParts.year = true;
    }
  }

  const invalidPartsArray = Object.keys(invalidParts).filter(part => invalidParts[part]) as DateSubitemName[];

  if (invalidPartsArray.length > 0) {
    return { errorType: ValidationError.INVALID, subitemNames: invalidPartsArray };
  }

  return undefined;
};
