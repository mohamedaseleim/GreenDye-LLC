<?php
// Sets up paid enrolment through Stripe for the GreenDye courses on
// learning.greendye.org, and hides the empty default category.
//
// It needs the Stripe payment gateway plugin (paygw_stripe) installed first.
// Without --apply it only prints what it would change. With --apply it:
//   1. enables the Stripe payment gateway and the "Enrolment on payment" method;
//   2. creates the payment account "GreenDye Stripe" (Stripe keys are NOT set here:
//      the site administrator enters them in Site administration > General >
//      Payments > Payment accounts);
//   3. adds "Enrolment on payment" in USD to each course, at the prices below
//      (an existing one is updated to these prices);
//   4. hides the default category "Category 1" if it has no courses.
// It also reports whether visitors can create an account and how email is sent.
//
// Usage, from the server:
//   php -d disable_functions= moodle/setup-stripe-enrolment.php            (dry run)
//   php -d disable_functions= moodle/setup-stripe-enrolment.php --apply
define('CLI_SCRIPT', true);

$moodleconfig = getenv('MOODLE_CONFIG') ?: '/home/green/web/learning.greendye.org/public_html/config.php';
require($moodleconfig);
require_once($CFG->libdir . '/clilib.php');
require_once($CFG->libdir . '/enrollib.php');

list($options, $unrecognised) = cli_get_params(['apply' => false, 'help' => false], ['h' => 'help']);
if ($options['help'] || $unrecognised) {
    echo "Usage: php -d disable_functions= setup-stripe-enrolment.php [--apply]\n";
    exit($unrecognised ? 1 : 0);
}

// Price of each course in US dollars.
$prices = [
    'GD-INST' => 89,
    'GD-INDV' => 49,
    'GD-DIGI' => 89,
    'GD-ACCR' => 89,
    'GD-PMGT' => 99,
    'GD-TECH' => 79,
    'GD-BDEV' => 79,
    'GD-QISO' => 99,
    'GD-ENVS' => 79,
    'GD-INDM' => 99,
];
$currency = 'USD';
$accountname = 'GreenDye Stripe';
$accountidnumber = 'greendye-stripe';

$apply = (bool)$options['apply'];
$todo = function(string $message) use ($apply) {
    echo ($apply ? 'Done: ' : 'Would do: ') . $message . "\n";
};

\core\session\manager::set_user(get_admin());

// 1. Gateway and enrolment method.
$gateways = core_plugin_manager::instance()->get_plugins_of_type('paygw');
if (empty($gateways['stripe'])) {
    cli_error('The Stripe payment gateway (paygw_stripe) is not installed. Install it first.');
}
if (empty(\core\plugininfo\paygw::get_enabled_plugins()['stripe'])) {
    if ($apply) {
        \core\plugininfo\paygw::enable_plugin('stripe', 1);
    }
    $todo('enable the Stripe payment gateway');
} else {
    echo "OK: Stripe payment gateway already enabled\n";
}
if (!enrol_is_enabled('fee')) {
    if ($apply) {
        \core\plugininfo\enrol::enable_plugin('fee', 1);
    }
    $todo('enable the "Enrolment on payment" method');
} else {
    echo "OK: \"Enrolment on payment\" already enabled\n";
}

// 2. Payment account.
$account = $DB->get_record('payment_accounts', ['idnumber' => $accountidnumber]);
if ($account) {
    $accountid = (int)$account->id;
    echo "OK: payment account \"{$account->name}\" exists (id {$accountid})\n";
} else {
    $accountid = 0;
    if ($apply) {
        $created = \core_payment\helper::save_payment_account((object)[
            'name' => $accountname,
            'idnumber' => $accountidnumber,
            'contextid' => context_system::instance()->id,
            'enabled' => 1,
        ]);
        $accountid = (int)$created->get('id');
    }
    $todo("create the payment account \"{$accountname}\"" . ($accountid ? " (id {$accountid})" : ''));
}

// 3. "Enrolment on payment" in each course.
$plugin = enrol_get_plugin('fee');
$studentrole = (int)$DB->get_field('role', 'id', ['shortname' => 'student'], MUST_EXIST);
foreach ($prices as $shortname => $price) {
    $course = $DB->get_record('course', ['shortname' => $shortname]);
    if (!$course) {
        echo "Missing course {$shortname}, skipped\n";
        continue;
    }
    $cost = number_format($price, 2, '.', '');
    $instances = $DB->get_records('enrol', ['courseid' => $course->id, 'enrol' => 'fee'], 'id');
    $instance = reset($instances);
    if (!$instance) {
        if ($apply) {
            $plugin->add_instance($course, [
                'status' => ENROL_INSTANCE_ENABLED,
                'cost' => $cost,
                'currency' => $currency,
                'customint1' => $accountid,
                'roleid' => $studentrole,
                'enrolperiod' => 0,
            ]);
        }
        $todo("add \"Enrolment on payment\" to {$shortname}: {$cost} {$currency}");
    } else if ((float)$instance->cost != (float)$cost || $instance->currency !== $currency
            || (int)$instance->customint1 !== $accountid || (int)$instance->status !== ENROL_INSTANCE_ENABLED) {
        if ($apply) {
            $plugin->update_instance($instance, (object)[
                'status' => ENROL_INSTANCE_ENABLED,
                'cost' => $cost,
                'currency' => $currency,
                'customint1' => $accountid,
            ]);
        }
        $todo("update \"Enrolment on payment\" in {$shortname} to {$cost} {$currency}");
    } else {
        echo "OK: {$shortname} already {$cost} {$currency}\n";
    }
}

// 4. Hide the empty default category.
foreach ($DB->get_records('course_categories', ['name' => 'Category 1']) as $record) {
    $category = core_course_category::get($record->id, MUST_EXIST, true);
    $courses = $category->get_courses_count(['recursive' => true]);
    if ($courses > 0 || $category->get_children_count() > 0) {
        echo "Skipped: \"Category 1\" (id {$record->id}) is not empty ({$courses} courses), left as it is\n";
    } else if (!$record->visible) {
        echo "OK: \"Category 1\" (id {$record->id}) already hidden\n";
    } else {
        if ($apply) {
            $category->hide();
        }
        $todo("hide the empty category \"Category 1\" (id {$record->id})");
    }
}

// Report only: what a buyer needs before paying.
$gatewayready = $accountid && $DB->record_exists('payment_gateways',
    ['accountid' => $accountid, 'gateway' => 'stripe', 'enabled' => 1]);
echo "\nStripe keys in the payment account: " . ($gatewayready ? 'set and enabled' :
    'not set yet (enter them in Site administration > General > Payments > Payment accounts)') . "\n";
echo 'Visitors can create an account: ' . (!empty($CFG->registerauth) ? "yes ({$CFG->registerauth})" : 'no') . "\n";
echo 'Outgoing email: ' . (!empty($CFG->smtphosts) ? 'SMTP server set' : 'no SMTP server set (PHP mail)') .
    ', no-reply address: ' . (!empty($CFG->noreplyaddress) ? $CFG->noreplyaddress : '(not set)') . "\n";
echo $apply ? "Finished.\n" : "Dry run only: nothing was changed. Run again with --apply to make these changes.\n";
