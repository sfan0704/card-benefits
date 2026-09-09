"use client";

import { useEffect, useState } from "react";

interface DisposableTestSignInFormProps {
  signInAction: (formData: FormData) => void | Promise<void>;
}

export function DisposableTestSignInForm({ signInAction }: DisposableTestSignInFormProps) {
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    setIsHydrated(true);
  }, []);

  return (
    <form action={signInAction} data-hydrated={isHydrated ? "true" : "false"}>
      <button
        className="button button-primary auth-button"
        disabled={!isHydrated}
        name="persona"
        type="submit"
        value="alex"
      >
        Test as Alex
      </button>
      <button
        className="button button-secondary auth-button"
        disabled={!isHydrated}
        name="persona"
        type="submit"
        value="blake"
      >
        Test as Blake
      </button>
    </form>
  );
}
