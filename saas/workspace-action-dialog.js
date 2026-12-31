(() => {
  'use strict';
  let active = false;

  window.oprunActionDialog = function ({
    title,
    message = '',
    fields = [],
    submitLabel = 'Confirm'
  }) {
    if (active) return Promise.resolve(null);
    active = true;

    return new Promise(resolve => {
      const previousFocus = document.activeElement;
      const dialog = document.createElement('dialog');
      dialog.className = 'workspace-action-dialog';
      dialog.setAttribute('aria-labelledby', 'workspace-action-title');

      const form = document.createElement('form');
      const heading = document.createElement('h2');
      heading.id = 'workspace-action-title';
      heading.textContent = title;
      form.append(heading);

      if (message) {
        const description = document.createElement('p');
        description.textContent = message;
        form.append(description);
      }

      for (const field of fields) {
        const label = document.createElement('label');
        label.textContent = field.label;

        const input = document.createElement(
          field.options ? 'select' :
          field.multiline ? 'textarea' : 'input'
        );

        input.name = field.name;
        if (field.options) {
          input.append(new Option('Select an option', ''));
          for (const value of field.options) {
            input.append(new Option(
              value.replaceAll('_', ' '), value
            ));
          }
        } else if (!field.multiline) {
          input.type = field.type || 'text';
        }

        input.value = field.value || '';
        input.required = Boolean(field.required);
        if (field.maxLength) input.maxLength = field.maxLength;
        if (field.minLength) input.minLength = field.minLength;
        input.addEventListener('input', () => input.setCustomValidity(''));
        label.append(input);
        form.append(label);
      }

      const actions = document.createElement('div');
      actions.className = 'dialog-actions';

      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.autofocus = true;
      cancel.className = 'secondary-button';
      cancel.textContent = 'Cancel';

      const submit = document.createElement('button');
      submit.type = 'submit';
      submit.className = 'primary-button';
      submit.textContent = submitLabel;

      actions.append(cancel, submit);
      form.append(actions);
      dialog.append(form);
      document.body.append(dialog);

      let result = null;
      let submitted = false;

      cancel.addEventListener('click', () => dialog.close());

      form.addEventListener('submit', event => {
        event.preventDefault();
        if (submitted || !dialog.open) return;
        for (const field of fields) {
          const input = form.elements.namedItem(field.name);
          if (!field.options) input.value = input.value.trim();
          if (field.minLength && input.value.length < field.minLength) {
            input.setCustomValidity('Enter at least ' + field.minLength + ' characters.');
            input.reportValidity();
            return;
          }
        }
        if (!form.reportValidity()) return;
        submitted = true;
        submit.disabled = true;
        result = Object.fromEntries(new FormData(form));
        dialog.close();
      });

      dialog.addEventListener('close', () => {
        dialog.remove();
        active = false;
        if (previousFocus?.isConnected) previousFocus.focus();
        resolve(result);
      }, {once:true});

      try {
        dialog.showModal();
        if (!dialog.open) {
          dialog.remove();
          active = false;
          resolve(null);
        }
      } catch {
        dialog.remove();
        active = false;
        resolve(null);
      }
    });
  };
})();
