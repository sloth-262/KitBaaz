declare namespace App {
  interface Locals {
    admin?: { email: string }; // set by src/middleware.ts on signed-in /admin pages
  }
}
