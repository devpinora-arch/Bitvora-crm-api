import {
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
} from 'class-validator';
import { isValidEmail } from '../utils/email-validator';

export function IsValidEmail(validationOptions?: ValidationOptions) {
  return function (object: Object, propertyName: string) {
    registerDecorator({
      name: 'isValidEmail',
      target: object.constructor,
      propertyName: propertyName,
      options: {
        message: '$property must be a valid email address',
        ...validationOptions,
      },
      validator: {
        validate(value: any, _args: ValidationArguments) {
          if (value === null || value === undefined || value === '') {
            return true;
          }
          return typeof value === 'string' && isValidEmail(value);
        },
      },
    });
  };
}
